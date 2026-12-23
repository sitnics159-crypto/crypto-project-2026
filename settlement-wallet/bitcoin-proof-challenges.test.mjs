import test from 'node:test';
import assert from 'node:assert/strict';
import {createBitcoinProofChallenges} from './bitcoin-proof-challenges.mjs';
const address='bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
test('challenge is scoped to configured address and session',()=>{
 let now=1000;
 const service=createBitcoinProofChallenges({configuredAddress:address,clock:()=>now});
 assert.throws(()=>service.issue('a','wrong'));
 const first=service.issue('a',address);
 const second=service.issue('a',address);
 assert.notEqual(first.message,second.message);
 assert.equal(service.verify('b',address,'AgA='),false);
 assert.equal(service.verify('a',address,'AgA='),false);
 assert.equal(service.verify('a',address,'AgA='),false);
 const third=service.issue('a',address);
 now=third.expiresAt;
 assert.equal(service.verify('a',address,'AgA='),false);
});
