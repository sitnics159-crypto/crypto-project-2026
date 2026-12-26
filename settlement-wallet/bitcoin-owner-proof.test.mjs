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

test('published BIP-322 simple P2WPKH reference is accepted, mutated message and wrong program rejected',()=>{
 const reference='AkcwRAIgZRfIY3p7/DoVTty6YZbWS71bc5Vct9p9Fia83eRmw2QCICK/ENGfwLtptFluMGs2KsqoNSk89pO7F29zJLUx9a/sASECx/EgAxlkQpQ9hYjgGu6EBCPMVPwVIVJqO4XCsMvViHI=';
 const referenceProgram='2b05d564e6a7a33c087f16e0f730d1440123799d';
 assert.equal(verifyBitcoinSimpleProof(referenceProgram,'Hello World',reference),true);
 assert.equal(verifyBitcoinSimpleProof(referenceProgram,'Changed message',reference),false);
 assert.equal(verifyBitcoinSimpleProof(program,'Hello World',reference),false);
 assert.equal(verifyBitcoinSimpleProof(referenceProgram,'Hello World',Buffer.from(reference,'base64').toString('hex')),false);
});
