import test from 'node:test';
import assert from 'node:assert/strict';
import {readPublicTokens,ethereumUsdcAmount,ETHEREUM_USDC_CONTRACT} from './tokens.mjs';
const a='0x'+'a'.repeat(40),b='0x'+'b'.repeat(40);
const entry={token:{type:'ERC-20',address_hash:b,symbol:'TEST',decimals:'18'},value:'1000000000000000001'};
test('routes and exact balances; exclude NFTs and deduplicate contracts',async()=>{
 for(const [network,route,testnet] of [['ethereum','mainnet',false],['sepolia','sepolia',true]]){
  const r=await readPublicTokens(network,a,{fetcher:async(url,options)=>{
   assert.equal(url,'https://crypto-project-2026.onrender.com/api/'+route+'/addresses/'+a+'/token-balances');
   assert.equal(options.credentials,'omit');
   return Response.json([entry,entry,{token:{type:'ERC-721'}}]);
  }});
  assert.equal(r.testnet,testnet);assert.equal(r.balances.length,1);
  assert.equal(r.balances[0].amount,'1.000000000000000001');assert.equal(r.incomplete,true);
 }
});
test('unsupported network and invalid input never call provider',async()=>{
 const fetcher=()=>assert.fail('unexpected request');
 await assert.rejects(readPublicTokens('shadownet',a,{fetcher}));
 await assert.rejects(readPublicTokens('ethereum','invalid',{fetcher}));
});
test('provider errors and invalid payload are not empty balances',async()=>{
 await assert.rejects(readPublicTokens('ethereum',a,{fetcher:async()=>new Response('',{status:429})}));
 await assert.rejects(readPublicTokens('sepolia',a,{fetcher:async()=>Response.json({})}));
 const r=await readPublicTokens('ethereum',a,{fetcher:async()=>Response.json([{...entry,value:'invalid'}])});
 assert.equal(r.balances[0].amount,null);assert.equal(r.incomplete,true);
});

test('Mainnet first page is marked incomplete when more pages exist',async()=>{
 const r=await readPublicTokens('ethereum',a,{fetcher:async()=>Response.json({items:[entry],next_page_params:{id:1}})});
 assert.equal(r.balances.length,1);assert.equal(r.incomplete,true);
});

const usdc={token:{type:'ERC-20',address_hash:ETHEREUM_USDC_CONTRACT,symbol:'USDC',decimals:'6'},value:'123456789012345678901234'};
test('native USDC uses exact contract and fixed decimals, not token symbol',()=>{
 assert.equal(ethereumUsdcAmount([entry,{...usdc,token:{...usdc.token,address_hash:'0x'+ETHEREUM_USDC_CONTRACT.slice(2).toUpperCase(),symbol:'untrusted label'}}]),'123456789012345678.901234');
 assert.equal(ethereumUsdcAmount([{...entry,token:{...entry.token,symbol:'USDC',decimals:6}}]),null);
 assert.equal(ethereumUsdcAmount([{...usdc,token:{...usdc.token,decimals:18}}]),null);
});
test('missing or duplicate USDC never becomes a fabricated zero',()=>{
 assert.equal(ethereumUsdcAmount([]),null);
 assert.equal(ethereumUsdcAmount([usdc,usdc]),null);
 assert.equal(ethereumUsdcAmount([{...usdc,value:'bad'}]),null);
 assert.equal(ethereumUsdcAmount([{...usdc,value:'0'}]),'0');
});
test('USDC only reports on mainnet, preserves exact amount and incomplete coverage',async()=>{
 const fetcher=async()=>Response.json({items:[usdc],next_page_params:{id:1}});
 const r=await readPublicTokens('ethereum',a,{fetcher});
 assert.equal(r.usdcAmount,'123456789012345678.901234');
 assert.equal(r.incomplete,true);
 const s=await readPublicTokens('sepolia',a,{fetcher:async()=>Response.json([usdc])});
 assert.equal(Object.hasOwn(s,'usdcAmount'),false);
});
test('USDC missing from RPC fallback is unknown not zero',async()=>{
 const r=await readPublicTokens('ethereum',a,{fetcher:async()=>Response.json({items:[],next_page_params:null,incomplete:true,source:'ethereum-rpc'})});
 assert.equal(r.usdcAmount,null);
});
