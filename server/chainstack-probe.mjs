import {createSepoliaRpc} from './chainstack-sepolia.mjs';
async function main(){
 const endpoint=process.env.CHAINSTACK_SEPOLIA_RPC_URL?.trim();
 if(!endpoint){console.log('Chainstack probe disabled: no configuration');return}
 const rpc=createSepoliaRpc({endpoint});
 const start=performance.now();
 await rpc.verifyNetwork();
 const block=await rpc.read('eth_blockNumber');
 if(typeof block!=='string'||!/^0x[0-9a-f]+$/i.test(block))throw new Error('Invalid block number');
 console.log(JSON.stringify({status:'ok',network:'sepolia',block,elapsedMs:Math.round(performance.now()-start)}));
}
main().catch(()=>{console.error('Chainstack Sepolia probe failed');process.exitCode=1});
