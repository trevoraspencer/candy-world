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
    assert.match(headers,/frame-ancestors 'none'/);
    assert.match(headers,/frame-src 'none'/);
    assert.match(headers,/object-src 'none'/);
    assert.match(headers,/connect-src 'none'/);
    assert.doesNotMatch(headers,/'unsafe-eval'/);
});
