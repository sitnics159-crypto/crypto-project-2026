import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {posix as path} from 'node:path';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
test('published Pages artifact includes every static wallet module and verifies each after deployment',()=>{
 const workflow=read('.github/workflows/static.yml');
 const stage=workflow.split('\n').filter(line=>line.trim().startsWith('install -m 644 ')).join('\n');
 const verify=workflow.split('\n').find(line=>line.includes('for file in index.html '));
 assert.ok(verify,'published verification list exists');
 const visited=new Set();
 function verifyModule(file){
  if(visited.has(file))return;
  visited.add(file);
  assert.ok(stage.split(/\s+/).includes(file),file+' missing from Pages staging');
  assert.ok(verify.split(/[\s;]+/).includes(file),file+' missing from publication verification');
  const source=read(file);
  for(const match of source.matchAll(/^\s*import\s+[^\n]*?from\s*['"]([.][^'"]+)['"]/gm)){
   verifyModule(path.normalize(path.join(path.dirname(file),match[1])));
  }
 }
 verifyModule('wallet/preview-ui.mjs');
 assert.ok(visited.has('wallet/tron-signing.mjs'));
 assert.ok(visited.has('wallet/ethereum-connect.mjs'));
 assert.ok(visited.has('wallet/ton-preview.mjs'));
});
test('OKX direct link is a proper app launch with a fixed public URL, not a self-link or auth callback',()=>{
 const html=read('wallet/index.html');
 const publicPage='https://sitnics159-crypto.github.io/crypto-project-2026/wallet/';
 const href=html.match(/id="open-okx-tron" href="([^"]+)"/)?.[1];
 assert.ok(href);
 const url=new URL(href);
 assert.equal(url.protocol,'okx:');
 assert.equal(url.host,'wallet');
 assert.equal(url.pathname,'/dapp/url');
 assert.deepEqual([...url.searchParams],[['dappUrl',publicPage]]);
 assert.ok(html.includes('id="okx-tron-page-url" type="url" readonly value="'+publicPage+'"'));
});

test('Pages deploy includes the pinned, generated OKX Connect bundle and verifies it after publishing',()=>{
 const workflow=read('.github/workflows/static.yml');
 assert.ok(workflow.includes('npm run build:okx-mobile'));
 const stage=workflow.split('\n').find(line=>line.trim().startsWith('install -m 644 wallet/index.html '));
 const verify=workflow.split('\n').find(line=>line.includes('for file in index.html '));
 assert.ok(stage.split(/\s+/).includes('wallet/okx-mobile-bundle.mjs'));
 assert.ok(verify.split(/[\s;]+/).includes('wallet/okx-mobile-bundle.mjs'));
 const pkg=JSON.parse(read('package.json'));
 assert.equal(pkg.dependencies['@okxconnect/universal-provider'],'1.9.1');
 assert.match(read('wallet/preview-ui.mjs'),/import\('\.\/okx-mobile-bundle\.mjs'\)/);
});
