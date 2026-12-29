import test from 'node:test';
import assert from 'node:assert/strict';
import {createUsdFundingQr} from './usd-funding-qr.mjs';
const now=1700000000000;
function fixture(){
  return {now, intent:{id:'intent-1',ownerId:'owner-1',currency:'USD',amountMinor:1000},
    authorization:{environment:'production',walletFundingApproved:true,settlementCurrency:'USD',
      settlementAccountId:'acct-1',ownerId:'owner-1',providerId:'processor-1',checkoutOrigins:['https://checkout.example.test']},
    checkout:{id:'checkout-1',providerId:'processor-1',settlementAccountId:'acct-1',ownerId:'owner-1',
      intentId:'intent-1',currency:'USD',amountMinor:1000,status:'awaiting_payment',environment:'production',
      expiresAt:now+60000,url:'https://checkout.example.test/p/session-01'}};
}
test('verified server fixture: QR contains exact hosted link; never credits wallet',async()=>{
  const f=fixture();
  let encoded;
  const result=await createUsdFundingQr({...f,renderQr:async v=>{encoded=v;return 'data:image/png;base64,AAAA';}});
  assert.equal(encoded,f.checkout.url);
  assert.equal(result.amountMinor,1000);
  assert.equal(result.checkoutUrl,encoded);
  assert.equal(result.settled,false);
  assert.equal(result.contributesToBalance,false);
  assert.equal(result.status,'awaiting_payment');
});
const cases=[
 ['missing authorization',f=>delete f.authorization],
 ['unapproved wallet',f=>f.authorization.walletFundingApproved=false],
 ['sandbox authorization',f=>f.authorization.environment='sandbox'],
 ['sandbox checkout',f=>f.checkout.environment='sandbox'],
 ['non-USD settlement',f=>f.authorization.settlementCurrency='MDL'],
 ['wrong currency',f=>f.checkout.currency='USDT'],
 ['wrong amount',f=>f.checkout.amountMinor=1],
 ['wrong owner',f=>f.checkout.ownerId='other'],
 ['wrong account',f=>f.checkout.settlementAccountId='other'],
 ['wrong provider',f=>f.checkout.providerId='other'],
 ['wrong intent',f=>f.checkout.intentId='other'],
 ['expired',f=>f.checkout.expiresAt=now],
 ['excessive validity',f=>f.checkout.expiresAt=now+900001],
 ['already settled',f=>f.checkout.status='settled'],
 ['HTTP',f=>f.checkout.url='http://checkout.example.test/p/x'],
 ['lookalike',f=>f.checkout.url='https://checkout.example.test.attacker.test/p/x'],
 ['userinfo',f=>f.checkout.url='https://user@checkout.example.test/p/x'],
 ['redirect host',f=>f.checkout.url='https://attacker.test/p/x'],
 ['fragment',f=>f.checkout.url='https://checkout.example.test/p/x#secret'],
 ['invalid amount',f=>f.intent.amountMinor=1.5],
 ['non-exact origin',f=>f.authorization.checkoutOrigins=['https://checkout.example.test/p/']],
 ['homepage',f=>f.checkout.url='https://checkout.example.test/']
];
for(const [name,patch] of cases)test('reject '+name+' before QR creation',async()=>{
 const f=fixture();patch(f);
 await assert.rejects(createUsdFundingQr({...f,renderQr:async()=>{assert.fail('must not encode');}}),/usd_qr_unavailable/);
});
test('reject malformed encoder output',async()=>{await assert.rejects(createUsdFundingQr({...fixture(),renderQr:async()=> 'not a PNG'}),/usd_qr_unavailable/);});
