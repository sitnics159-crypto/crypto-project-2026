// Read-only TRON adapter. Never signs transactions or credits a ledger.
export const OWNER = 'TN3EZbMdEtQ6MYTckofZz5cgmTDcdJM3Fa';
export const USDT = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const unavailable=()=>({status:'unavailable',atomic:null,balance:null});
function format(value){
 if(typeof value!=='string'||!/^\d{1,78}$/.test(value))throw Error('AMOUNT');
 const n=BigInt(value);
 if(n>2n**256n-1n)throw Error('AMOUNT');
 return {status:'available',atomic:n.toString(),balance:(n/1000000n).toString()+'.'+(n%1000000n).toString().padStart(6,'0')};
}
export async function readTronUsdt(fetcher=fetch){
 try{
  const response=await fetcher('https://api.trongrid.io/v1/accounts/'+OWNER,{redirect:'error',signal:AbortSignal.timeout(8000)});
  if(response.status===429)return unavailable();
  if(response.ok){
   const body=await response.json();
   if(body.success===true&&Array.isArray(body.data)&&body.data.length===1){
    const entries=Array.isArray(body.data[0].trc20)?body.data[0].trc20.filter(row=>row&&Object.hasOwn(row,USDT)):[];
    if(entries.length===1)return format(entries[0][USDT]);
    if(entries.length>1)return unavailable();
   }
  }else if(response.status>=400&&response.status<500&&response.status!==404)return unavailable();
 }catch{}
 // Direct read-only call to the fixed USDT contract, independent of token indexing.
 // ABI address is the 20-byte payload of the fixed Base58Check owner.
 const parameter='846479ebcdc8e5d9cb962653d317c23f8cbfce659'.padStart(64,'0');
 try{
  const response=await fetcher('https://api.trongrid.io/walletsolidity/triggerconstantcontract',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
   headers:{'content-type':'application/json',accept:'application/json'},
   body:JSON.stringify({owner_address:OWNER,contract_address:USDT,function_selector:'balanceOf(address)',parameter,visible:true})
  });
  if(!response.ok)return unavailable();
  const body=await response.json();
  if(body?.result?.result!==true||!Array.isArray(body.constant_result)||body.constant_result.length!==1||
     typeof body.constant_result[0]!=='string'||!/^[0-9a-fA-F]{64}$/.test(body.constant_result[0]))return unavailable();
  return format(BigInt('0x'+body.constant_result[0]).toString());
 }catch{return unavailable();}
}
