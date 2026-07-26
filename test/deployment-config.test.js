'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

test('workflows use immutable actions without persisted checkout credentials',()=>{
    for(const workflow of ['.github/workflows/deploy.yml','.github/workflows/validate.yml']){
        const source=read(workflow);
        const actionRefs=[...source.matchAll(/^\s*-\s+uses:\s*([^@\s]+)@([^\s#]+)/gm)];
        assert.ok(actionRefs.length>0,`${workflow} must use at least one action`);
        for(const [,action,ref] of actionRefs){
            assert.match(ref,/^[0-9a-f]{40}$/,`${action} must use an immutable commit SHA`);
        }
        if(source.includes('actions/checkout@'))assert.match(source,/persist-credentials:\s*false/);
        if(source.includes('actions/setup-node@')){
            assert.match(source,/node-version:\s*24/);
            assert.match(source,/package-manager-cache:\s*false/);
        }
    }
    const deploy=read('.github/workflows/deploy.yml');
    assert.match(deploy,/wranglerVersion:\s*"4\.\d+\.\d+"/);
    assert.match(deploy,/node --test/);
    assert.ok(deploy.indexOf('node --test')<deploy.indexOf('cloudflare/wrangler-action@'),'tests must pass before deployment');
});

// Splits `_headers` into its path rules so each policy can be asserted against
// the scope it actually applies to.
function headerRules(){
    const rules=new Map();
    let current=null;
    for(const line of read('_headers').split('\n')){
        if(!line.trim()||line.trim().startsWith('#'))continue;
        if(!/^\s/.test(line)){current=line.trim();rules.set(current,[]);continue;}
        if(current)rules.get(current).push(line.trim());
    }
    return rules;
}

test('static deployment sends the required browser security headers',()=>{
    const headers=read('_headers');
    for(const name of [
        'Cache-Control',
        'Content-Security-Policy',
        'Cross-Origin-Opener-Policy',
        'Cross-Origin-Resource-Policy',
        'Permissions-Policy',
        'Referrer-Policy',
        'Strict-Transport-Security',
        'X-Content-Type-Options'
    ])assert.match(headers,new RegExp(`^\\s+${name}:`,'m'),`${name} must be configured`);
    const global=headerRules().get('/*').join('\n');
    assert.match(global,/frame-ancestors 'none'/);
    assert.match(global,/frame-src 'none'/);
    assert.match(global,/object-src 'none'/);
    assert.match(global,/connect-src 'none'/,'the site itself must never reach the network');
    assert.match(global,/manifest-src 'self'/,'the web app manifest must be loadable');
    assert.doesNotMatch(headers,/'unsafe-eval'/);
});

test('only the service worker may reach the network, and only same-origin',()=>{
    const rules=headerRules();
    const worker=rules.get('/sw.js');
    assert.ok(worker,'/sw.js needs its own header rule');
    const text=worker.join('\n');
    // The global connect-src 'none' would block the worker's own fetches, and
    // two CSP headers intersect rather than override — so the strict one must
    // be explicitly unset for this path.
    assert.ok(worker.some(line=>line==='! Content-Security-Policy'),
        'the global CSP must be unset before the worker policy can apply');
    assert.match(text,/Content-Security-Policy:.*connect-src 'self'/);
    assert.doesNotMatch(text,/connect-src 'none'/);
    assert.doesNotMatch(text,/connect-src [^;]*\*/,'the worker must not be allowed cross-origin requests');
    assert.doesNotMatch(text,/'unsafe-eval'|'unsafe-inline'/);
});
