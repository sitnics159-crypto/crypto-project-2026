import test from 'node:test';
import assert from 'node:assert/strict';
import {createPersonalWatchReader} from './personal-public-watch.mjs';
import {USDT_MASTER} from '../wallet/ton-preview.mjs';
const raw='0:'+'42'.repeat(32);
const b=Buffer.alloc(36);b[0]=0x51;b.fill(0x42,2,34);let crc=0;
for(const x of b.subarray(0,34)){crc^=x<<8;for(let i=0;i<8;i++)crc=((crc&0x8000)?((crc<<1)^0x1021):(crc<<1))&0xffff;}b.writeUInt16BE(crc,34);
const address=b.toString('base64url');
test('USDT watch separates absence, source outage and invalid tokens without logging address or amount',async()=>{
 const orig=console.info,events=[];console.info=s=>events.push(JSON.parse(s));
 try{
  const read=async({primary=[],fallback,status=200})=>{
   const rows=await createPersonalWatchReader({PERSONAL_WALLET_WATCH_TON:address},{fetcher:async url=>{
    let u=new URL(url);
    if(u.pathname.endsWith('/accountStates'))return Response.json({accounts:[{address:raw,status:'active',balance:'0'}]});
    if(u.pathname.endsWith('/jetton/wallets')){assert.equal(u.searchParams.get('owner_address'),raw);assert.equal(u.searchParams.get('jetton_address'),USDT_MASTER);return primary===null?Response.json({}, {status:503}):Response.json({jetton_wallets:primary});}
    assert.equal(u.origin,'https://tonapi.io');assert.ok(decodeURIComponent(u.pathname).includes(raw+'/jettons/'+USDT_MASTER));return Response.json(fallback,{status});
   }})();
   return rows.find(r=>r.asset==='USDT');
  };
  let r=await read({fallback:{error:`account ${raw} has no jetton wallet ${USDT_MASTER}`},status:404});
  assert.equal(r.status,'public_no_token_wallet');assert.equal(r.amount,'0');assert.equal(events.at(-1).reason,'no_wallet_confirmed');
  r=await read({primary:null,fallback:{error:'unavailable'},status:503});assert.equal(r.status,'unavailable');assert.equal(r.amount,null);assert.equal(events.at(-1).reason,'http_503');
  r=await read({fallback:{jetton:{address:USDT_MASTER,decimals:6},wallet_address:{address:raw},balance:'1234567'}});assert.equal(r.amount,'1.234567');assert.equal(r.contributesToBalance,false);assert.equal(events.at(-1).reason,'indexed');
  r=await read({fallback:{jetton:{address:raw,decimals:6},wallet_address:{address:raw},balance:'1234567'}});assert.equal(r.amount,null);assert.equal(events.at(-1).reason,'transport_or_invalid_response');
  const logs=JSON.stringify(events);assert.ok(!logs.includes(raw));assert.ok(!logs.includes(address));assert.ok(!logs.includes('1234567'));assert.ok(!logs.includes('1.234567'));
 }finally{console.info=orig;}
});
