import test from 'node:test';
import assert from 'node:assert/strict';
import {formatWei,readPublicBalance} from './balance.mjs';
const a='0x'+'a'.repeat(40);
test('exact native balances, no floating point rounding',()=>{
 assert.equal(formatWei('1000000000000000001'),'1.000000000000000001');
 assert.equal(formatWei('0'),'0');
 for(const x of [null,0,'-1','1e18','00','9'.repeat(78)])assert.throws(()=>formatWei(x));
});
test('route and identity verified; testnet labelled',async()=>{
 for(const [network,route,testnet] of [['ethereum','mainnet',false],['sepolia','sepolia',true]]){
 const r=await readPublicBalance(network,a,{fetcher:async(url,opts)=>{
 assert.equal(url,'https://crypto-project-2026.onrender.com/api/'+route+'/addresses/'+a);
 assert.equal(opts.credentials,'omit');
 return Response.json({hash:a,coin_balance:'123'});
 }});
 assert.deepEqual(r,{amount:'0.000000000000000123',currency:'ETH',source:'Powered by Blockscout',testnet});
 }
});
test('mismatch, missing balance and provider error are not zero',async()=>{
 for(const data of [{hash:'0x'+'b'.repeat(40),coin_balance:'0'},{hash:a,coin_balance:null}])await assert.rejects(readPublicBalance('ethereum',a,{fetcher:async()=>Response.json(data)}));
 await assert.rejects(readPublicBalance('ethereum',a,{fetcher:async()=>new Response('',{status:429})}));
});

test('designated Ethereum address falls back to matching RPC response without ownership proof',async()=>{
 const address='0x61a53b4908a5651e903ca8dc154bc615e821bcf3';
 const result=await readPublicBalance('ethereum',address,{fetcher:async url=>url.endsWith('/ethereum-owner')?Response.json({address,wei:'0'}):new Response('',{status:503})});
 assert.equal(result.amount,'0');assert.equal(result.source,'PublicNode RPC');
 await assert.rejects(readPublicBalance('ethereum',address,{fetcher:async url=>url.endsWith('/ethereum-owner')?Response.json({address:a,wei:'0'}):new Response('',{status:503})}));
});
