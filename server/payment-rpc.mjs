export function createSandboxRpc(endpoint, fetcher=fetch) {
 const url=new URL(endpoint);
 if(url.protocol!=='https:'||url.username||url.password) throw new Error('HTTPS RPC required');
 async function rpc(method,params=[]){
 const res=await fetcher(url,{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000)});
 if(!res.ok) throw new Error('RPC unavailable');
 const data=await res.json();
 if(data.error||data.id!==1||data.result==null) throw new Error('RPC evidence unavailable');
 return data.result;
 }
 return async function evidence(hash){
 if(!/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error('Invalid hash');
 if(BigInt(await rpc('eth_chainId'))!==11155111n) throw new Error('Wrong chain');
 const tx=await rpc('eth_getTransactionByHash',[hash]);
 const receipt=await rpc('eth_getTransactionReceipt',[hash]);
 if(tx.hash?.toLowerCase()!==hash.toLowerCase()||receipt.transactionHash?.toLowerCase()!==hash.toLowerCase()||!tx.blockHash||tx.blockHash!==receipt.blockHash||typeof tx.from!=='string'||!/^0x[0-9a-f]{40}$/i.test(tx.from)||/^0x0{40}$/i.test(tx.from)||!tx.to||tx.input!=='0x') throw new Error('Invalid native transfer');
 const block=await rpc('eth_getBlockByNumber',[receipt.blockNumber,false]);
 if(block.hash!==receipt.blockHash) throw new Error('Noncanonical block');
 const head=BigInt(await rpc('eth_blockNumber'));
 return {chainId:11155111,asset:'ETH',hash,success:receipt.status==='0x1',sender:tx.from,recipient:tx.to,amountWei:BigInt(tx.value).toString(),confirmations:Number(head-BigInt(receipt.blockNumber)+1n),timestamp:Number(BigInt(block.timestamp)*1000n)};
 };
}
