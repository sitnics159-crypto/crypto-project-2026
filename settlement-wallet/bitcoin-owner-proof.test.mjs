import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyBitcoinSimpleProof} from './bitcoin-owner-proof.mjs';
const program='751e76e8199196d454941c45d1b3a323f1433bd6';
test('reject malformed witnesses and unsupported programs',()=>{
 for(const sig of ['', 'not base64','AgA=', 'smpAgA=', 'A'.repeat(200),null,{}]){
  assert.equal(verifyBitcoinSimpleProof(program,'ownership only',sig),false);
 }
 for(const p of ['',null,'00'.repeat(32),'zz'.repeat(20)]){
  assert.equal(verifyBitcoinSimpleProof(p,'ownership only','AgA='),false);
 }
 assert.equal(verifyBitcoinSimpleProof(program,'x'.repeat(4097),'AgA='),false);
});
