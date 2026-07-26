'use strict';

// Exercises the deploy workflow's post-deploy verification step against a stub
// that behaves the way Cloudflare does: the site-wide header rule is applied to
// error responses too, a per-path rule overrides it for the service worker, and
// a path that is new in a release is not routable the instant wrangler returns.
//
// That last detail broke the first version of this step: it read headers from a
// 404 and blamed the site-wide policy for what was really a slow rollout.

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const WORKFLOW = path.join(__dirname, '..', '.github', 'workflows', 'deploy.yml');
const GLOBAL_CSP = "default-src 'self'; script-src 'self'; worker-src 'self'; connect-src 'none'; object-src 'none'";
const WORKER_CSP = "default-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'";
const ALWAYS_SERVED = new Set(['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png']);

// Pulls the shell body out of the `run: |` block so the test always runs the
// script that actually ships, not a copy that can drift from it.
function extractVerificationScript() {
    const text = fs.readFileSync(WORKFLOW, 'utf8');
    const marker = '- name: Verify production headers and installable assets';
    assert.ok(text.includes(marker), 'the deploy workflow must still have a verification step');
    const body = text.split(marker)[1].split('run: |')[1];
    const lines = [];
    for(const line of body.split('\n').slice(1)) {
        if(line.trim() && !line.startsWith('          ')) break;
        lines.push(line.slice(10));
    }
    return lines.join('\n');
}

function startStub({ workerDelayMs = 0, workerEverAppears = true, workerCsp = WORKER_CSP }) {
    const startedAt = Date.now();
    const server = http.createServer((req, res) => {
        const isWorker = req.url === '/sw.js';
        const live = isWorker
            ? workerEverAppears && Date.now() - startedAt >= workerDelayMs
            : ALWAYS_SERVED.has(req.url);
        res.writeHead(live ? 200 : 404, {
            // The site-wide rule reaches error responses as well — this is what
            // made a plain 404 look like a policy leak.
            'Content-Security-Policy': live && isWorker ? workerCsp : GLOBAL_CSP,
            'Content-Length': '0'
        });
        res.end();
    });
    return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// Deliberately async: the stub server shares this process, so a synchronous
// exec would block the event loop and the script's own curl calls would hang
// waiting on a server that can never answer them.
function runVerification(port) {
    const script = extractVerificationScript()
        .replace(/https:\/\/candy-world\.vemo\.org/g, `http://127.0.0.1:${port}`)
        .replace(/\bsleep 5\b/g, 'sleep 0.2')   // keep the retry loop quick under test
        .replace(/seq 1 30/g, 'seq 1 15');
    return new Promise(resolve => {
        execFile('bash', ['-c', script], { encoding: 'utf8', timeout: 30000 }, (error, stdout, stderr) => {
            resolve({ code: error ? (error.code ?? 1) : 0, output: `${stdout || ''}${stderr || ''}` });
        });
    });
}

async function withStub(options, assertions) {
    const server = await startStub(options);
    try {
        await assertions(await runVerification(server.address().port));
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
}

test('a slow rollout is waited out rather than reported as a broken deploy', async () => {
    await withStub({ workerDelayMs: 1200 }, result => {
        assert.equal(result.code, 0, `verification should pass once the asset appears:\n${result.output}`);
        assert.match(result.output, /ok \/sw\.js/);
        assert.match(result.output, /page CSP locked down/);
        assert.match(result.output, /service worker may fetch/);
    });
});

test('an asset that never appears fails the deploy and names the real problem', async () => {
    await withStub({ workerEverAppears: false }, result => {
        assert.notEqual(result.code, 0, 'a missing service worker must fail the deploy');
        assert.match(result.output, /\/sw\.js is not being served/);
        assert.doesNotMatch(result.output, /inherited/,
            'a 404 must not be reported as a Content-Security-Policy problem');
    });
});

test('the site-wide connect-src none leaking onto the worker fails the deploy', async () => {
    await withStub({ workerCsp: GLOBAL_CSP }, result => {
        assert.notEqual(result.code, 0, 'this is the failure the step exists to catch');
        assert.match(result.output, /inherited connect-src 'none'/);
    });
});

test('the verification step covers every asset installability depends on', () => {
    const script = extractVerificationScript();
    for(const asset of ['/sw.js', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png']) {
        assert.ok(script.includes(asset), `${asset} must be verified against production`);
    }
    // --fail suppresses the body but not the headers, so a failed request still
    // yields a policy to misread. The status has to be checked separately.
    assert.doesNotMatch(script, /curl[^\n|]*-[a-zA-Z]*f[a-zA-Z]*[^\n|]*content-security/i);
    assert.match(script, /%\{http_code\}/, 'servability must be decided by status code');
});
