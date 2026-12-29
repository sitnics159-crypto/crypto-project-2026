import test from 'node:test';
import assert from 'node:assert/strict';
import {createUsdFundingQr} from './usd-funding-qr.mjs';
test('installed QR encoder produces a PNG for an isolated non-payment fixture',async()=>{
 const now=1700000000000;
 const result=await createUsdFundingQr({now,
  intent:{id:'intent-1',ownerId:'owner-1',currency:'USD',amountMinor:1000},
  authorization:{environment:'production',walletFundingApproved:true,settlementCurrency:'USD',
    settlementAccountId:'acct-1',ownerId:'owner-1',providerId:'processor-1',checkoutOrigins:['https://checkout.example.test']},
  checkout:{id:'checkout-1',providerId:'processor-1',settlementAccountId:'acct-1',ownerId:'owner-1',
    intentId:'intent-1',currency:'USD',amountMinor:1000,status:'awaiting_payment',environment:'production',
    expiresAt:now+60000,url:'https://checkout.example.test/p/session-01'}});
 const png=Buffer.from(result.qrDataUrl.split(',')[1],'base64');
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(png.readUInt32BE(16),320);
 assert.equal(png.readUInt32BE(20),320);
 assert.equal(result.settled,false);
});
