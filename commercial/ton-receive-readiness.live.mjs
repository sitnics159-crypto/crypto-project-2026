import assert from 'node:assert/strict';
const addresses=['0:a6c4290338b2f2ede4a111446656315e232e0e0d851f547af134f481f61241a5','0:eabaeadeab46e1caf633b5cab6d8f9939ff5a4055a6dcf2a0f4fe54c437c24c8'];
// Public CI logs deliberately omit wallet addresses, balances and transaction hashes.
const results=[];
for(const [i,address] of addresses.entries()){
 let successes=0;
 for(const [name,url] of [['TonAPI','https://tonapi.io/v2/accounts/'+encodeURIComponent(address)],['TON Center','https://toncenter.com/api/v3/accountStates?address='+encodeURIComponent(address)]]){
  try{
   const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
   if(!response.ok){console.log('Wallet',i+1,name,'HTTP',response.status);continue;}
   const data=await response.json();
   const account=name==='TonAPI'?data:data.accounts?.[0];
   if(!account||String(account.address).toLowerCase()!==address){console.log('Wallet',i+1,name,'identity not matched');continue;}
   const status=account.status??account.account_status;
   console.log('Wallet',i+1,name,'identity matched; state:', ['active','uninit','nonexist','frozen','uninitialized','non-existent'].includes(status)?status:'unknown');
   if(status==='active')successes++;
  }catch{console.log('Wallet',i+1,name,'unavailable');}
 }
 results.push(successes>=2);
 await new Promise(r=>setTimeout(r,1500));
}
console.log('Wallet 1: excluded from receiving recommendations pending owner review, irrespective of diagnostic result.');
assert.equal(results[1],true,'Selected wallet 2 must be active in both independent sources');
console.log('Selected wallet 2 confirmed active; checking indexed USDT token wallet.');
const {USDT_MASTER}=await import('./ton-index-screening.mjs');
const {checkUsdtWalletIdentity}=await import('./ton-usdt-wallet-identity.mjs');
const owner=addresses[1];
const response=await fetch('https://tonapi.io/v2/accounts/'+encodeURIComponent(owner)+'/jettons/'+encodeURIComponent(USDT_MASTER),{redirect:'error',signal:AbortSignal.timeout(15000)});
assert.ok(response.ok,'Selected wallet USDT token account lookup unavailable');
const token=await response.json();
const wallet=token.wallet_address?.address;
assert.ok(typeof wallet==='string'&&/^0:[0-9a-f]{64}$/.test(wallet),'USDT token account not established');
assert.equal(await checkUsdtWalletIdentity(owner,wallet),true,'USDT master and decimals must match');
console.log('Selected wallet: indexed USDT identity matches. Ownership, actual credit and spending control remain unproven.');
