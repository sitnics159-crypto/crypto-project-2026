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
 verifyModule('wallet/tron-owner-ui.mjs');
 assert.ok(visited.has('wallet/tron-signing.mjs'));
 assert.ok(visited.has('wallet/ethereum-connect.mjs'));
 assert.ok(visited.has('wallet/ton-preview.mjs'));
});
test('Keeper TRON flow exposes the selected address and never launches an undocumented wallet deep link',()=>{
 const html=read('wallet/index.html');
 assert.match(html,/id="tron-keeper-address">TSCtCHxPh2Ece5h73V4cBkdy7Ac3NPWF6E</);
 assert.match(html,/id="keeper-tron-owner-flow" hidden/);
 assert.match(html,/id="keeper-tron-url" readonly/);
 assert.match(html,/id="keeper-tron-verify" type="button" disabled/);
 assert.doesNotMatch(html,/okx:\/\/|id="open-okx-tron"|tronlinkoutside:\/\//);
 const ui=read('wallet/tron-owner-ui.mjs');
 assert.doesNotMatch(ui,/keeperTronAccountState|requestKeeperTronAccounts|waitKeeperTronCapabilities|discoverTronProvider/);
 assert.doesNotMatch(html,/id="(?:connect-tron|keeper-tron-connect-address)"/);
 assert.match(html,/preview-ui\.mjs\?v=ownership-status-3/);
 assert.match(ui,/location\.origin===TRON_ORIGIN&&location\.pathname==='\/account\/wallet\/'/);
 assert.match(ui,/mobileSignUrl\(pending\)/);
 assert.match(ui,/result\.verified!==true\|\|result\.persisted!==true/);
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
 assert.doesNotMatch(read('wallet/preview-ui.mjs'),/import\('\.\/okx-mobile-bundle\.mjs'\)/);
});

test('TRON QR is local, optional and shares the validated direct-link challenge',()=>{
 const html=read('wallet/index.html'),ui=read('wallet/tron-owner-ui.mjs'),entry=read('wallet/ton-qr-entry.mjs');
 assert.match(html,/id="keeper-tron-qr-wrap" hidden/);
 assert.match(html,/canvas id="keeper-tron-qr"/);
 assert.match(ui,/renderTronQr\(qr,url.value\)/);
 assert.match(ui,/QR-код недоступен. Используйте прямую ссылку/);
 assert.match(ui,/expiryTimer=setTimeout/);
 assert.match(entry,/validatedTronQrUrl\(link\)/);
 assert.match(entry,/QRCode\.toCanvas/);
 assert.doesNotMatch(ui,/api\.qrserver\.com|chart\.googleapis\.com/);
});

test('TRON signing page opts out of generic wallet account authorization',()=>{assert.match(read('wallet/tron-sign-page.mjs'),/allowAuthorization:false/);});

test('Ethereum initial status does not assert unverified ownership before JavaScript runs',()=>{
 const html=read('wallet/index.html');
 assert.match(html,/id="ethereum-owner-status" role="status">Статус владения пока неизвестен\./);
});

test('TRON entry is independent of public preview and Ethereum modules',()=>{
 const html=read('wallet/index.html'),ui=read('wallet/tron-owner-ui.mjs');
 assert.match(html,/src="\.\/tron-owner-ui\.mjs\?v=1"/);
 assert.doesNotMatch(ui,/from ['"]\.\/(?:preview-ui|ethereum-connect|balance)\.mjs/);
 assert.doesNotMatch(read('wallet/preview-ui.mjs'),/keeper-tron-prepare/);
});
