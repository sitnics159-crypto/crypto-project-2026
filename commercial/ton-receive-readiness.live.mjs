import assert from 'node:assert/strict';
const addresses=['0:a6c4290338b2f2ede4a111446656315e232e0e0d851f547af134f481f61241a5','0:eabaeadeab46e1caf633b5cab6d8f9939ff5a4055a6dcf2a0f4fe54c437c24c8'];
// Public CI logs deliberately omit wallet addresses, balances and transaction hashes.
let ok=0;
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
 if(successes>=2)ok++;
 await new Promise(r=>setTimeout(r,1500));
}
assert.equal(ok,2,'Both sources must independently confirm active account state for each wallet');
console.log('Two sources confirm active accounts; ownership, USDT credit and spending control are not proven.');
