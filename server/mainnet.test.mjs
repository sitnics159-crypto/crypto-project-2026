import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import net from 'node:net';
import { createSepoliaHttpServer } from './sepolia-http.mjs';
import { createMainnetHandler } from './blockscout-mainnet.mjs';
const hash='0x'+'a'.repeat(64);
const path='/transactions/'+hash;
test('disabled by default, rejects writes and unknown operations',async()=>{
 const h=createMainnetHandler({apiKey:'test',fetchUpstream:()=>assert.fail('unexpected upstream')});
 assert.equal((await h(new Request('http://localhost'+path))).status,503);
 assert.equal((await h(new Request('http://localhost'+path,{method:'POST'}))).status,405);
 assert.equal((await h(new Request('http://localhost/unknown'))).status,404);
 assert.equal((await h(new Request('http://localhost'+path+'?apikey=bad'))).status,400);
});
test('fixed upstream, no redirects, rate limit',async()=>{
 let calls=0;
 const h=createMainnetHandler({enabled:true,apiKey:'test',now:()=>1000,fetchUpstream:async(url,options)=>{
  calls++; assert.equal(url.origin,'https://api.blockscout.com'); assert.equal(url.pathname,'/1/api/v2'+path); assert.equal(options.redirect,'error'); return Response.json({hash});
 }});
 for(let i=0;i<2;i++) assert.equal((await h(new Request('http://localhost'+path))).status,200);
 assert.equal((await h(new Request('http://localhost'+path))).status,429);
 assert.equal(calls,2);
});
test('HTTP routes isolate Mainnet and Sepolia',async()=>{
 const mock=(chain)=>async(url)=>{assert.equal(url.pathname,'/'+chain+'/api/v2'+path);return Response.json({chain});};
 const server=createSepoliaHttpServer({apiKey:'test',fetchUpstream:mock('11155111'),mainnet:{enabled:true,apiKey:'test',fetchUpstream:mock('1')}});
 server.listen(0,'127.0.0.1'); await once(server,'listening');
 try {
 const base='http://127.0.0.1:'+server.address().port;
 for(const [network,chain] of [['mainnet','1'],['sepolia','11155111']]){
 const r=await fetch(base+'/api/'+network+path);assert.equal(r.status,200);assert.deepEqual(await r.json(),{chain});
 }
 assert.equal((await fetch(base+'/api/mainnet'+path,{method:'POST'})).status,405);
 }finally{server.close();await once(server,'close');}
});

test('shared HTTP quota across networks',async()=>{
 const mock=async()=>Response.json({ok:true});
 const server=createSepoliaHttpServer({apiKey:'test',fetchUpstream:mock,mainnet:{enabled:true,apiKey:'test',fetchUpstream:mock}});
 server.listen(0,'127.0.0.1'); await once(server,'listening');
 try {const base='http://127.0.0.1:'+server.address().port;
 const results=await Promise.all(Array.from({length:6},(_,i)=>fetch(base+'/api/'+(i%2?'mainnet':'sepolia')+path)));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,200,200,200,200,429]);
 await Promise.all(results.map(r=>r.text()));
 }finally{server.close();await once(server,'close');}
});

test('HTTP server applies bounded slow-client timeouts',async()=>{
 const server=createSepoliaHttpServer();
 assert.equal(server.connectionsCheckingInterval,1_000);
 assert.equal(server.headersTimeout,10_000);
 assert.equal(server.requestTimeout,15_000);
 assert.equal(server.keepAliveTimeout,5_000);
});

test('slow incomplete HTTP headers are rejected and server remains healthy',async()=>{
 const server=createSepoliaHttpServer({apiKey:'test'});
 server.headersTimeout=100;
 server.requestTimeout=200;
 // Keep the production scan interval; only shorten the timeout thresholds.
 server.listen(0,'127.0.0.1'); await once(server,'listening');
 const address=server.address();
 try {
  const socket=net.createConnection(address.port,'127.0.0.1');
  await once(socket,'connect');
  let response='';
  socket.on('data',chunk=>{response+=chunk.toString('latin1');});
  socket.write('GET /healthz HTTP/1.1\r\nHost: localhost\r\nX-Slow: ');
  await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(new Error('slow headers were not timed out')),3000);
   socket.once('close',()=>{clearTimeout(timer);resolve();});
   socket.once('error',err=>{clearTimeout(timer);reject(err);});
  });
  assert.ok(response.includes('HTTP/1.1 408'), 'server should return 408 for slow headers');
  const health=await fetch('http://127.0.0.1:'+address.port+'/healthz');
  assert.equal(health.status,200);
  await health.text();
 } finally {
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
 }
});

 test('Mainnet token balances have a bounded per-attempt deadline without changing other routes', async (t) => {
 const original = AbortSignal.timeout;
 const deadlines = [];
 t.mock.method(AbortSignal, 'timeout', (ms) => { deadlines.push(ms); return original(ms); });
 const h = createMainnetHandler({enabled:true,apiKey:'test',fetchUpstream:async(url)=>{if(url.pathname.endsWith('/tokens')){assert.equal(url.searchParams.get('type'),'ERC-20');return Response.json({items:[],next_page_params:null});}return Response.json({});}});
 const address='0x'+'a'.repeat(40);
 assert.equal((await h(new Request('http://localhost/addresses/'+address+'/token-balances'))).status,200);
 assert.equal((await h(new Request('http://localhost/addresses/'+address))).status,200);
 assert.deepEqual(deadlines,[8000,10000]);
 });

test('token page fallback uses fixed direct host without gateway credentials',async()=>{
 const address='0x'+'a'.repeat(40);let calls=0;let quota=0;
 const h=createMainnetHandler({enabled:true,apiKey:'private-test',reserveStart:async()=>{quota++;return true;},fetchUpstream:async(url,options)=>{
  calls++;assert.equal(options.redirect,'error');assert.equal(url.searchParams.get('type'),'ERC-20');
  if(calls===1){assert.equal(url.origin,'https://api.blockscout.com');return new Response('',{status:503});}
  assert.equal(url.origin,'https://eth.blockscout.com');assert.equal(url.pathname,'/api/v2/addresses/'+address+'/tokens');assert.equal(url.searchParams.has('apikey'),false);
  return Response.json({items:[{token:{type:'ERC-20',address_hash:address},value:'1'}],next_page_params:null});
 }});
 const r=await h(new Request('http://localhost/addresses/'+address+'/token-balances'));assert.equal(r.status,200);assert.equal((await r.json()).items.length,1);assert.equal(calls,2);assert.equal(quota,2);
});
test('token fallback does not bypass provider rate limit or fabricate empty holdings',async()=>{
 const address='0x'+'a'.repeat(40);let calls=0;
 const h=createMainnetHandler({enabled:true,apiKey:'test',fetchUpstream:async()=>{calls++;return new Response('',{status:429});}});
 assert.equal((await h(new Request('http://localhost/addresses/'+address+'/token-balances'))).status,429);assert.equal(calls,1);
 const broken=createMainnetHandler({enabled:true,apiKey:'test',fetchUpstream:async()=>Response.json({})});
 assert.equal((await broken(new Request('http://localhost/addresses/'+address+'/token-balances'))).status,502);
});

test('independent RPC fallback returns exact curated balances with explicit incomplete coverage',async()=>{
 const address='0x'+'a'.repeat(40);let calls=0;let quota=0;
 const h=createMainnetHandler({enabled:true,apiKey:'private-test',reserveStart:async()=>{quota++;return true;},fetchUpstream:async()=>new Response('',{status:503}),fetchRpc:async(url,options)=>{
  calls++;assert.equal(url.origin,'https://ethereum-rpc.publicnode.com');assert.equal(options.redirect,'error');assert.equal(url.search,'');assert.equal(options.method,'POST');
  const p=JSON.parse(options.body);
  let result;
  if(p.method==='eth_chainId')result='0x1';
  else if(p.method==='eth_blockNumber')result='0x123';
  else {assert.equal(p.method,'eth_call');assert.equal(p.params[1],'0x123');assert.equal(p.params[0].data,'0x70a08231'+address.slice(2).padStart(64,'0'));result='0x'+(calls===3?1234567890123456789n:0n).toString(16).padStart(64,'0');}
  return Response.json({jsonrpc:'2.0',id:p.id,result});
 }});
 const r=await h(new Request('http://localhost/addresses/'+address+'/token-balances'));
 assert.equal(r.status,200);const p=await r.json();assert.equal(p.incomplete,true);assert.equal(p.source,'ethereum-rpc');assert.equal(p.block,'291');assert.equal(p.items.length,1);assert.equal(p.items[0].value,'1234567890123456789');assert.equal(p.items[0].token.symbol,'UNI');assert.equal(calls,6);assert.equal(quota,8);
});

test('independent RPC fallback returns validated ERC-20 transfer history with explicit partial coverage',{timeout:15000},async()=>{
 const address='0x'+'d'.repeat(40),token='0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
 const from='0x'+'1'.repeat(40),topic='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
 const word=x=>'0x'+x.slice(2).padStart(64,'0'),addressTopic=word(address);
 let rpcCalls=0,quota=0;
 const h=createMainnetHandler({enabled:true,apiKey:'test',reserveStart:async()=>{quota++;return true;},
  fetchUpstream:async()=>new Response('',{status:503}),
  fetchRpc:async(_url,options)=>{
   rpcCalls++;const p=JSON.parse(options.body);let result;
   if(p.method==='eth_chainId')result='0x1';
   else if(p.method==='eth_blockNumber')result='0x123456';
   else if(p.method==='eth_getLogs'){
    assert.equal(p.params[0].fromBlock,'0x'+(BigInt('0x123456')-9000n).toString(16));assert.equal(p.params[0].toBlock,'0x123456');
    const incoming=p.params[0].topics[2]===addressTopic;
    result=p.params[0].address.includes(token)&&incoming?[{address:token,topics:[topic,word(from),addressTopic],data:'0x'+'1312d0'.padStart(64,'0'),transactionHash:'0x'+'a'.repeat(64),blockNumber:'0x123450',logIndex:'0x2',removed:false}]:[];
   }else throw new Error('Unexpected RPC method');
   return Response.json({jsonrpc:'2.0',id:p.id,result});
  }});
 const response=await h(new Request('http://localhost/addresses/'+address+'/token-transfers'));
 assert.equal(response.status,200);const payload=await response.json();
 assert.equal(payload.source,'ethereum-rpc');assert.equal(payload.incomplete,true);
 assert.equal(payload.coverage,'curated-contracts-recent-9000-blocks');
 assert.equal(payload.items.length,1);assert.equal(payload.items[0].transaction_hash,'0x'+'a'.repeat(64));
 assert.equal(payload.items[0].from.hash,from);assert.equal(payload.items[0].to.hash,address);
 assert.equal(payload.items[0].total.value,'1250000');assert.equal(payload.items[0].token.symbol,'USDC');
 assert.equal(rpcCalls,4);assert.equal(quota,3);
});
test('independent ERC-20 transfer RPC fallback rejects a wrong chain',async()=>{
 const address='0x'+'d'.repeat(40);
 const h=createMainnetHandler({enabled:true,apiKey:'test',reserveStart:async()=>true,
  fetchUpstream:async()=>new Response('',{status:503}),
  fetchRpc:async(_url,options)=>{const p=JSON.parse(options.body);return Response.json({jsonrpc:'2.0',id:p.id,result:p.method==='eth_chainId'?'0x5':'0x123456'});}
 });
 const response=await h(new Request('http://localhost/addresses/'+address+'/token-transfers'));
 assert.equal(response.status,502);
});

test('Mainnet address balance falls back to validated latest Ethereum RPC data',{timeout:10000},async()=>{
 const address='0x'+'a'.repeat(40);let calls=0,quota=0;
 const balance=1234567890123456789n;
 const h=createMainnetHandler({enabled:true,apiKey:'test',reserveStart:async()=>{quota++;return true;},
  fetchUpstream:async()=>new Response('',{status:503}),
  fetchRpc:async(url,options)=>{
   calls++;assert.equal(url.origin,'https://ethereum-rpc.publicnode.com');assert.equal(options.redirect,'error');
   const p=JSON.parse(options.body);let result;
   if(p.method==='eth_chainId')result='0x1';
   else if(p.method==='eth_blockNumber')result='0x123';
   else {assert.equal(p.method,'eth_getBalance');assert.deepEqual(p.params,[address,'latest']);result='0x'+balance.toString(16);}
   return Response.json({jsonrpc:'2.0',id:p.id,result});
  }});
 const response=await h(new Request('http://localhost/addresses/'+address));
 assert.equal(response.status,200);const payload=await response.json();
 assert.equal(payload.hash,address);assert.equal(payload.coin_balance,balance.toString());
 assert.equal(payload.block_number_balance_updated_at,291);
 assert.equal(payload.source,'ethereum-rpc');assert.equal(payload.incomplete,true);
 assert.equal(calls,3);assert.equal(quota,2);
});
test('Mainnet address RPC fallback rejects a wrong chain',async()=>{
 const address='0x'+'a'.repeat(40);
 const h=createMainnetHandler({enabled:true,apiKey:'test',reserveStart:async()=>true,
  fetchUpstream:async()=>new Response('',{status:503}),
  fetchRpc:async(_url,options)=>{const p=JSON.parse(options.body);return Response.json({jsonrpc:'2.0',id:p.id,result:'0x5'});}
 });
 const response=await h(new Request('http://localhost/addresses/'+address));
 assert.equal(response.status,502);
});

test('transfer RPC failover uses a narrower window and validates chain and filter',{timeout:20000},async()=>{
 const address='0x'+'d'.repeat(40);let secondary=0,primary=0;
 const h=createMainnetHandler({enabled:true,apiKey:'test',reserveStart:async()=>true,
  fetchUpstream:async()=>new Response('',{status:503}),
  fetchRpc:async(url,options)=>{
   const p=JSON.parse(options.body);
   if(url.host==='ethereum-rpc.publicnode.com'){primary++;return new Response('',{status:503});}
   assert.equal(url.host,'eth.llamarpc.com');secondary++;
   assert.equal(url.search,'');assert.equal(options.redirect,'error');
   let result;
   if(p.method==='eth_chainId')result='0x1';
   else if(p.method==='eth_blockNumber')result='0x123456';
   else {assert.equal(p.method,'eth_getLogs');assert.equal(p.params[0].address.length,4);assert.equal(p.params[0].fromBlock,'0x'+(0x123456-1000).toString(16));assert.equal(p.params[0].topics[1],'0x'+address.slice(2).padStart(64,'0'));result=[];}
   return Response.json({jsonrpc:'2.0',id:p.id,result});
  }});
 const response=await h(new Request('http://localhost/addresses/'+address+'/token-transfers?filter=from'));
 assert.equal(response.status,200);const data=await response.json();
 assert.equal(data.incomplete,true);assert.equal(data.coverage,'curated-contracts-recent-1000-blocks');assert.equal(primary,1);assert.equal(secondary,3);
});
test('transfer RPC does not bypass HTTP 429 or substitute a sample for pagination',async()=>{
 const address='0x'+'d'.repeat(40);let rpcCalls=0;
 const h=createMainnetHandler({enabled:true,apiKey:'test',reserveStart:async()=>true,
  fetchUpstream:async()=>new Response('',{status:503}),
  fetchRpc:async()=>{rpcCalls++;return new Response('',{status:429,headers:{'retry-after':'7'}});}});
 const path='http://localhost/addresses/'+address+'/token-transfers';
 assert.equal((await h(new Request(path+'?block_number=123'))).status,502);
 assert.equal(rpcCalls,0);
 const limited=await h(new Request(path));assert.equal(limited.status,429);assert.equal(limited.headers.get('retry-after'),'7');
 assert.equal(rpcCalls,1);
});
