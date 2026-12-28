import test from 'node:test';
import assert from 'node:assert/strict';
import {friendlyAddress,recipientAddress,USDT_MASTER,ATTACHED_NANO,usdtAtomic,prepareUsdtTransfer,transferBody,assertKeeperAccount} from './personal-usdt-transfer.mjs';
const sender='0:'+'12'.repeat(32),recipient='0:'+'34'.repeat(32),wallet='0:'+'56'.repeat(32);
const address=friendlyAddress(recipient,false);
test('USDT official master and TON address CRC, mainnet only',()=>{
 assert.equal(friendlyAddress(USDT_MASTER),'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs');
 assert.equal(recipientAddress(address),recipient);
 assert.throws(()=>recipientAddress(address.slice(0,-1)+(address.at(-1)==='A'?'B':'A')));
 assert.throws(()=>recipientAddress(friendlyAddress(USDT_MASTER)));
 for(const value of ['0','-1','1e2','1.1234567','NaN','1,2'])assert.throws(()=>usdtAtomic(value));
 assert.equal(usdtAtomic('20.000001'),20000001n);
});
test('TEP-74 BOC decodes to expected opcode, amount, addresses and memo',()=>{
 const buffer=Buffer.from(transferBody({sender,recipient,amount:20000001n,queryId:9n,memo:'123'}),'base64');
 assert.equal(buffer.subarray(0,4).toString('hex'),'b5ee9c72');
 assert.deepEqual([...buffer.subarray(4,9)],[1,1,1,1,0]);
 assert.equal(buffer[9],buffer.length-11);assert.equal(buffer[11],0);
 const bits=[...buffer.subarray(13)].map(b=>b.toString(2).padStart(8,'0')).join('');let offset=0;
 const read=n=>{const result=BigInt('0b'+bits.slice(offset,offset+n));offset+=n;return result;};
 const coins=()=>{const len=Number(read(4));return len?read(len*8):0n;};
 const addr=()=>{assert.equal(read(3),4n);assert.equal(read(8),0n);return '0:'+read(256).toString(16).padStart(64,'0');};
 assert.equal(read(32),0x0f8a7ea5n);assert.equal(read(64),9n);assert.equal(coins(),20000001n);
 assert.equal(addr(),recipient);assert.equal(addr(),sender);assert.equal(read(1),0n);assert.equal(coins(),1n);assert.equal(read(1),0n);assert.equal(read(32),0n);assert.equal(String.fromCharCode(Number(read(8)),Number(read(8)),Number(read(8))),'123');
 assert.equal(offset,bits.length);assert.equal(buffer[12],bits.length/4);
});
function fetcher({balance='30000000',ton='200000000',master=USDT_MASTER,tokenWallet=wallet}={}){
 return async url=>{const u=new URL(url);assert.equal(u.origin,'https://tonapi.io');
 if(u.pathname.includes('/methods/')){assert.equal(u.searchParams.get('args'),sender);assert.ok(decodeURIComponent(u.pathname).includes(USDT_MASTER));return Response.json({success:true,exit_code:0,decoded:{jetton_wallet_address:wallet}});}
 if(u.pathname.includes('/jettons/'))return Response.json({balance,wallet_address:{address:tokenWallet},jetton:{address:master,decimals:6}});
 return Response.json({address:sender,status:'active',balance:ton});};
}
test('preparation targets sender jetton wallet, not recipient/master, and does not sign or broadcast',async()=>{
 const tx=await prepareUsdtTransfer({sender,address,amount:'20',fetcher:fetcher(),now:1700000000000});
 assert.equal(tx.from,sender);assert.equal(tx.network,'-239');assert.equal(tx.validUntil,1700000180);
 assert.equal(tx.messages.length,1);assert.equal(tx.messages[0].address,friendlyAddress(wallet));assert.equal(tx.messages[0].amount,ATTACHED_NANO);
 for(const options of [{balance:'1'},{ton:'0'},{master:recipient},{tokenWallet:recipient}])await assert.rejects(prepareUsdtTransfer({sender,address,amount:'20',fetcher:fetcher(options)}));
 await assert.rejects(prepareUsdtTransfer({sender,address:friendlyAddress(sender),amount:'1',fetcher:fetcher()}));
});
test('only matching Tonkeeper mainnet account can submit',()=>{
 const connected={account:{address:sender,chain:'-239'},device:{appName:'tonkeeper'}};
 assert.doesNotThrow(()=>assertKeeperAccount(connected,sender));
 assert.throws(()=>assertKeeperAccount({...connected,account:{address:recipient,chain:'-239'}},sender));
 assert.throws(()=>assertKeeperAccount({...connected,account:{address:sender,chain:'-3'}},sender));
 assert.throws(()=>assertKeeperAccount({...connected,device:{appName:'other'}},sender));
});
