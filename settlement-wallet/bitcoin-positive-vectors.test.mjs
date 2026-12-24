import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyBitcoinSimpleProof} from './bitcoin-owner-proof.mjs';
// Public signatures from bitcoin/bips bip-0322/basic-test-vectors.json.
const vectors=[
  {
    "message": "",
    "signatures": [
      "smpAkcwRAIgM2gBAQqvZX15ZiysmKmQpDrG83avLIT492QBzLnQIxYCIBaTpOaD20qRlEylyxFSeEA2ba9YOixpX8z46TSDtS40ASECx/EgAxlkQpQ9hYjgGu6EBCPMVPwVIVJqO4XCsMvViHI=",
      "smpAkgwRQIhAPkJ1Q4oYS0htvyuSFHLxRQpFAY56b70UvE7Dxazen0ZAiAtZfFz1S6T6I23MWI2lK/pcNTWncuyL8UL+oMdydVgzAEhAsfxIAMZZEKUPYWI4BruhAQjzFT8FSFSajuFwrDL1Yhy"
    ]
  },
  {
    "message": "Hello World",
    "signatures": [
      "smpAkcwRAIgZRfIY3p7/DoVTty6YZbWS71bc5Vct9p9Fia83eRmw2QCICK/ENGfwLtptFluMGs2KsqoNSk89pO7F29zJLUx9a/sASECx/EgAxlkQpQ9hYjgGu6EBCPMVPwVIVJqO4XCsMvViHI=",
      "smpAkgwRQIhAOzyynlqt93lOKJr+wmmxIens//zPzl9tqIOua93wO6MAiBi5n5EyAcPScOjf1lAqIUIQtr3zKNeavYabHyR8eGhowEhAsfxIAMZZEKUPYWI4BruhAQjzFT8FSFSajuFwrDL1Yhy"
    ]
  }
];
for(const {message,signatures} of vectors) for(const signature of signatures) test('BIP322 official vector '+JSON.stringify(message)+' '+signature.slice(0,15),()=>{
 const witness=Buffer.from(signature.slice(3),'base64');
 const pub=witness.subarray(-33);
 const program=createHash('ripemd160').update(createHash('sha256').update(pub).digest()).digest('hex');
 assert.equal(verifyBitcoinSimpleProof(program,message,signature),true);
 assert.equal(verifyBitcoinSimpleProof(program,message+'!',signature),false);
 assert.equal(verifyBitcoinSimpleProof('00'.repeat(20),message,signature),false);
});
