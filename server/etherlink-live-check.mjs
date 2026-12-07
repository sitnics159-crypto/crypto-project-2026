import assert from 'node:assert/strict';
import {createEtherlinkReader,ETHERLINK_SHADOWNET} from './etherlink-shadownet.mjs';
import {readBoundedJson} from './bounded-json.mjs';
const hashes=[
 '0x4044d5899b57d84e24bf36a3d4fce86b3422378484aad6775c5edb35bf2c8736',
 '0xe98724eb83ed7ca70a3c03fb8d4a4a71266a5640606fd6d3403292901e56937b'
];
function decimal(units){
 const n=BigInt(units),d=10n**18n,f=(n%d).toString().padStart(18,'0').replace(/0+$/,'');
 return (n/d).toString()+(f?'.'+f:'');
}
const reader=createEtherlinkReader();
await reader.verifyNetwork();
for(const hash of hashes){
 const r=await reader.readTransaction(hash);
 assert.ok(['included_success','included_failed'].includes(r.status),'Known public sample must be included');
 const response=await fetch(ETHERLINK_SHADOWNET.explorer+'/api/v2/transactions/'+hash,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
 assert.equal(response.status,200,'Explorer HTTP response');
 const e=await readBoundedJson(response,1024*1024);
 assert.equal(e.hash?.toLowerCase(),hash);
 assert.equal(e.from?.hash?.toLowerCase(),r.from);
 assert.equal(e.to?.hash?.toLowerCase()??null,r.to);
 assert.equal(String(e.block_number??e.block),r.block);
 assert.match(String(e.value),/^\d{1,78}$/);
 assert.equal(decimal(e.value),r.declaredValue);
 assert.ok(e.status==='ok'||e.status==='error','Unexpected explorer status');
 assert.equal(r.status,e.status==='ok'?'included_success':'included_failed');
 console.log(JSON.stringify({hash,block:r.block,status:r.status,declaredValue:r.declaredValue,fee:r.fee,timestamp:r.timestamp,crossCheck:'rpc+explorer',finality:'not_verified'}));
 await new Promise(resolve=>setTimeout(resolve,1000));
}
