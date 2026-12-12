import test from 'node:test';
import assert from 'node:assert/strict';
import { createMainnetHandler } from './blockscout-mainnet.mjs';

const address='0x000000000000000000000000000000000000dead';
const topic='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const addressTopic='0x'+address.slice(2).padStart(64,'0');
const token='0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const from='0x0000000000000000000000000000000000000001';
const to='0x0000000000000000000000000000000000000002';
const word=x=>'0x'+x.slice(2).padStart(64,'0');

test('Mainnet ERC-20 history falls back to validated Ethereum RPC logs',async()=>{
  const calls=[];
  const fetchRpc=async(_url,options)=>{
    const body=JSON.parse(options.body);calls.push(body);
    let result;
    if(body.method==='eth_chainId')result='0x1';
    else if(body.method==='eth_blockNumber')result='0x123456';
    else if(body.method==='eth_getLogs'){
      const filter=body.params[0],contract=filter.address;
      const isIncoming=filter.topics[2]===addressTopic;
      result=contract===token&&isIncoming?[{
        address:token,topics:[topic,word(from),addressTopic],data:'0x'+(1250000n).toString(16),
        transactionHash:'0x'+'a'.repeat(64),blockNumber:'0x123450',logIndex:'0x2',removed:false
      }]:[];
    } else throw new Error('Unexpected RPC method');
    return Response.json({jsonrpc:'2.0',id:body.id,result});
  };
  const handler=createMainnetHandler({
    enabled:true,apiKey:'test-key',fetchUpstream:async()=>new Response('{}',{status:502}),
    fetchRpc,reserveStart:async()=>true
  });
  const response=await handler(new Request('https://local.test/addresses/'+address+'/token-transfers'));
  assert.equal(response.status,200);
  const payload=await response.json();
  assert.equal(payload.source,'ethereum-rpc');
  assert.equal(payload.incomplete,true);
  assert.equal(payload.items.length,1);
  assert.equal(payload.items[0].transaction_hash,'0x'+'a'.repeat(64));
  assert.equal(payload.items[0].from.hash,from);
  assert.equal(payload.items[0].to.hash,address);
  assert.equal(payload.items[0].total.value,'1250000');
  assert.equal(payload.items[0].token.symbol,'USDC');
  assert.equal(calls.filter(x=>x.method==='eth_getLogs').length,8);
});

test('Mainnet ERC-20 RPC fallback rejects a wrong chain',async()=>{
  const handler=createMainnetHandler({
    enabled:true,apiKey:'test-key',fetchUpstream:async()=>new Response('{}',{status:502}),
    fetchRpc:async(_url,options)=>{
      const body=JSON.parse(options.body);
      return Response.json({jsonrpc:'2.0',id:body.id,result:body.method==='eth_chainId'?'0x5':'0x123456'});
    },
    reserveStart:async()=>true
  });
  const response=await handler(new Request('https://local.test/addresses/'+address+'/token-transfers'));
  assert.equal(response.status,502);
});
