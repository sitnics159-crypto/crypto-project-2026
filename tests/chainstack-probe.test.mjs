import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
function run(value){
 return spawnSync(process.execPath,['server/chainstack-probe.mjs'],{encoding:'utf8',env:{...process.env,CHAINSTACK_SEPOLIA_RPC_URL:value},timeout:5000});
}
test('probe is disabled without credentials',()=>{
 const r=run('');
 assert.equal(r.status,0);
 assert.match(r.stdout,/probe disabled/);
});
test('invalid configuration fails without leaking credentials',()=>{
 const secret='http://example.invalid/private-test-secret';
 const r=run(secret);
 assert.equal(r.status,1);
 assert.match(r.stderr,/Chainstack Sepolia probe failed/);
 assert.ok(!(r.stdout+r.stderr).includes(secret));
});
