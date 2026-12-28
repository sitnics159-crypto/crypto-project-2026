import test from 'node:test';
import assert from 'node:assert/strict';
import {BTC_SCOPE,parseBtcAmount,validateBtcAddress,submitBtcTransfer,assertBtcSession,discoverBtcPaymentWallet,waitBtcPaymentWallet,connectBtcPaymentRail,btcPaymentConnectError,restoreBtcPaymentRail,waitBtcPaymentApproval,isPendingBtcConnection,mountBtcPayment} from './personal-btc-transfer.mjs';
const owner='1BoatSLRHtKNngkdXEeobR76b53LETtpyT',recipient='3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy';
test('BTC decimal conversion is exact and rejects invalid values',()=>{
 assert.equal(parseBtcAmount('0.00000001'),1n);assert.equal(parseBtcAmount('1.23456789'),123456789n);
 for(const val of ['0','-1','1e-8','0.000000001','21000000.00000001','NaN'])assert.throws(()=>parseBtcAmount(val));
});
test('mainnet address checksum and network',async()=>{
 assert.equal(await validateBtcAddress(owner),owner);assert.equal(await validateBtcAddress(recipient),recipient);
 const segwit='bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
 assert.equal(await validateBtcAddress(segwit),segwit);
 for(const bad of [owner.slice(0,-1)+'U','tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4',segwit.slice(0,-1)+'5','BC1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4'])await assert.rejects(validateBtcAddress(bad));
});
test('send uses only confirmed account and mainnet with exact satoshis',async()=>{
 let recorded;const client={getSession:async()=>({sessionScopes:{[BTC_SCOPE]:{accounts:[BTC_SCOPE+':'+owner]}}}),invokeMethod:async request=>{recorded=request;return {txid:'f'.repeat(64)};}};
 assert.equal(await submitBtcTransfer(client,owner,recipient,'0.00001234'),'f'.repeat(64));
 assert.deepEqual(recorded,{scope:BTC_SCOPE,request:{method:'sendTransfer',params:{recipients:[{address:recipient,amount:'1234'}],account:{address:owner}}}});
});
test('mismatched owner or invalid destination never invokes transfer',async()=>{
 let calls=0;const client={getSession:async()=>({sessionScopes:{[BTC_SCOPE]:{accounts:[BTC_SCOPE+':'+recipient]}}}),invokeMethod:async()=>{calls++;}};
 await assert.rejects(assertBtcSession(client,owner));await assert.rejects(submitBtcTransfer(client,owner,recipient,'1'));
 await assert.rejects(submitBtcTransfer(client,owner,owner,'1'));await assert.rejects(submitBtcTransfer(client,owner,'bad','1'));assert.equal(calls,0);
});
test('no TXID is never considered success',async()=>{
 const client={getSession:async()=>({sessionScopes:{[BTC_SCOPE]:{accounts:[BTC_SCOPE+':'+owner]}}}),invokeMethod:async()=>({})};
 await assert.rejects(submitBtcTransfer(client,owner,recipient,'1'),/unknown_result/);
});
test('native Wallet Standard MetaMask discovery does not depend on SDK detection',async()=>{
 const target=new EventTarget();const native={name:'MetaMask',chains:['bitcoin:mainnet'],features:{'bitcoin:connect':{connect(){}}}};
 target.addEventListener('wallet-standard:app-ready',e=>e.detail.register(native,{name:'Other',chains:['bitcoin:mainnet'],features:native.features}));
 const discovery=discoverBtcPaymentWallet(target);assert.equal(await waitBtcPaymentWallet(discovery),native);discovery.close();
});
test('discovery rejects multiple MetaMask providers',()=>{
 const target=new EventTarget();const a=()=>({name:'MetaMask',chains:['bitcoin:mainnet'],features:{'bitcoin:connect':{connect(){}}}});
 target.addEventListener('wallet-standard:app-ready',e=>e.detail.register(a(),a()));
 const discovery=discoverBtcPaymentWallet(target);assert.throws(()=>discovery.select(),/ambiguous/);discovery.close();
});
function nativeFixture(){
 let address=owner,network='Mainnet',calls=[];
 const wallet={name:'MetaMask',chains:['bitcoin:mainnet'],get accounts(){return [{address,chains:['bitcoin:mainnet']}];},features:{
 'bitcoin:connect':{connect:async()=>({accounts:[{address,chains:['bitcoin:mainnet']}]})},
 'sats-connect:':{provider:{request:async(method,params)=>{
  calls.push({method,params});
  if(method==='getInfo')return {result:{methods:['sendTransfer','getAddresses']}};
  if(method==='getAddresses')return {result:{addresses:[{address,purpose:'payment'}],network:{bitcoin:{name:network}}}};
  if(method==='sendTransfer')return {result:{txid:'e'.repeat(64)}};
 }}}
 }};
 return {wallet,calls,setAddress:a=>address=a,setNetwork:n=>network=n};
}
test('native Sats Connect requires explicit Mainnet and matching payment account before transfer',async()=>{
 const f=nativeFixture();const rail=await connectBtcPaymentRail(f.wallet,owner);
 assert.equal(await rail.send(recipient,'0.00001234'),'e'.repeat(64));
 assert.deepEqual(f.calls.at(-1),{method:'sendTransfer',params:{recipients:[{address:recipient,amount:1234}]}});
 f.setAddress(recipient);await assert.rejects(rail.send(recipient,'1'),/account/);
 f.setAddress(owner);f.setNetwork('Testnet');await assert.rejects(rail.send(recipient,'1'),/account/);
 assert.equal(f.calls.filter(c=>c.method==='sendTransfer').length,1);
});
test('native provider without sendTransfer capability is not connected for payments',async()=>{
 const f=nativeFixture();f.wallet.features['sats-connect:'].provider.request=async()=>({result:{methods:['getAddresses']}});
 await assert.rejects(connectBtcPaymentRail(f.wallet,owner),/payments_unsupported/);
});
test('native connection error distinguishes pending, denied and unavailable',()=>{
 assert.match(btcPaymentConnectError({code:-32002},'test'),/уже открыт/);
 assert.match(btcPaymentConnectError({code:4001},'test'),/отклонён/);
 assert.match(btcPaymentConnectError(Error('provider'),'test'),/не обнаружен/);
});
test('already authorized SDK account does not invoke connect or request a new popup',async()=>{
 let connects=0;const client={getSession:async()=>({sessionScopes:{[BTC_SCOPE]:{accounts:[BTC_SCOPE+':'+owner]}}}),invokeMethod:async()=>{throw Error('unexpected send');}};
 const wallet={client,features:{'bitcoin:connect':{connect:async()=>{connects++;throw Error('pending');}}}};
 const rail=await connectBtcPaymentRail(wallet,owner);assert.equal(typeof rail.send,'function');assert.equal(connects,0);
});
test('new unauthorized account requests connection exactly once',async()=>{
 let connects=0,authorized=false;
 const client={getSession:async()=>({sessionScopes:authorized?{[BTC_SCOPE]:{accounts:[BTC_SCOPE+':'+owner]}}:{}}),invokeMethod:async()=>{}};
 const wallet={client,features:{'bitcoin:connect':{connect:async()=>{connects++;authorized=true;return {accounts:[{address:owner}]};}}}};
 const rail=await connectBtcPaymentRail(wallet,owner);assert.equal(typeof rail.send,'function');assert.equal(connects,1);
});
test('pending approval waits for existing session and never invokes connect again',async()=>{
 let connects=0,polls=0;
 const client={getSession:async()=>({sessionScopes:++polls>=3?{[BTC_SCOPE]:{accounts:[BTC_SCOPE+':'+owner]}}:{}}),invokeMethod:async()=>{}};
 const wallet={client,features:{'bitcoin:connect':{connect:async()=>{connects++;throw Object.assign(Error('pending'),{code:-32002});}}}};
 const rail=await waitBtcPaymentApproval(wallet,owner,null,{timeoutMs:100,intervalMs:1});
 assert.equal(typeof rail?.send,'function');assert.equal(connects,0);
});
test('pending timeout does not reissue authorization or transfer',async()=>{
 let connects=0,invokes=0;
 const client={getSession:async()=>({sessionScopes:{}}),invokeMethod:async()=>{invokes++;}};
 const wallet={client,features:{'bitcoin:connect':{connect:async()=>{connects++;}}}};
 assert.equal(await waitBtcPaymentApproval(wallet,owner,null,{timeoutMs:4,intervalMs:1}),null);
 assert.equal(connects,0);assert.equal(invokes,0);
 assert.equal(isPendingBtcConnection({rpcCode:-32002}),true);
});
test('unconnected native wallet is never queried or reconnected while polling',async()=>{
 let calls=0;const wallet={accounts:[],features:{'bitcoin:connect':{connect:async()=>{calls++;}},'sats-connect:':{provider:{request:async()=>{calls++;}}}}};
 assert.equal(await restoreBtcPaymentRail(wallet,owner),null);
 assert.equal(await waitBtcPaymentApproval(wallet,owner,null,{timeoutMs:4,intervalMs:1}),null);assert.equal(calls,0);
});
test('primary button actively retries a closed approval instead of passive checking',async()=>{
 const ids=['payment','copy','receive','recipient','amount','preview','send','payment-status','payment-connect','tx-link'];
 const elements=new Map(ids.map(id=>['personal-btc-'+id,{disabled:false,value:'',textContent:'',listeners:{},addEventListener(type,fn){this.listeners[type]=fn;}}]));
 elements.get('personal-btc-payment').dataset={owner,verified:'true'};
 let connects=0,authorized=false,sends=0,pending=true;
 const client={getSession:async()=>({sessionScopes:authorized?{[BTC_SCOPE]:{accounts:[BTC_SCOPE+':'+owner]}}:{}}),invokeMethod:async()=>{sends++;}};
 const wallet={client,features:{'bitcoin:connect':{connect:async()=>{connects++;if(pending)throw Object.assign(Error('pending'),{code:-32002});authorized=true;return {accounts:[{address:owner}]};}}}};
 mountBtcPayment({getElementById:id=>elements.get(id)},async()=>({openMetaMaskBitcoin:async()=>({wallet,client,close:async()=>{}})}));
 const button=elements.get('personal-btc-payment-connect'),preview=elements.get('personal-btc-preview');
 await button.listeners.click();assert.equal(connects,1);assert.match(button.textContent,/Повторить подключение/);assert.equal(preview.disabled,true);
 // The owner closes the old popup, then explicitly clicks again.
 pending=false;await button.listeners.click();assert.equal(connects,2);assert.equal(preview.disabled,false);assert.match(elements.get('personal-btc-payment-status').textContent,/MetaMask подключён/);assert.equal(sends,0);
});
