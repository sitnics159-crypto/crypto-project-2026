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
 // One independent indexed lookup. Require explicit matching contract and owner;
 // missing rows or malformed responses are unavailable, never fabricated zero.
 try{
  const query=new URLSearchParams({start:'0',limit:'20',contract_address:USDT,holder_address:OWNER});
  const response=await fetcher('https://apilist.tronscanapi.com/api/token_trc20/holders?'+query,{redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok)return unavailable();
  const body=await response.json();
  if(!Array.isArray(body.trc20_tokens)||body.trc20_tokens.length>20)return unavailable();
  const rows=body.trc20_tokens.filter(row=>row?.holder_address===OWNER&&row?.contract_address===USDT);
  if(rows.length!==1)return unavailable();
  return format(rows[0].balance);
 }catch{return unavailable();}
}
