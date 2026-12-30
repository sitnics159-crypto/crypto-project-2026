// TEP-74, TON mainnet only. No private keys or automatic transaction submission.
export const USDT_MASTER='0:b113a994b5024a16719f69139328eb759596c38a25f59028b146fecdc3621dfe';
export const ATTACHED_NANO='100000000';
const raw=/^0:[0-9a-f]{64}$/;
const validRaw=a=>typeof a==='string'&&raw.test(a)&&a!=='0:'+'0'.repeat(64);
function crc(bytes){let n=0;for(const b of bytes){n^=b<<8;for(let i=0;i<8;i++)n=((n&0x8000)?(n<<1)^0x1021:n<<1)&65535;}return n;}
function b64(bytes){return btoa(String.fromCharCode(...bytes));}
export function friendlyAddress(address,bounceable=true){
 if(!validRaw(address))throw Error('invalid_address');
 const b=[bounceable?0x11:0x51,0,...address.slice(2).match(/../g).map(x=>parseInt(x,16))];
 const c=crc(b);return b64([...b,c>>8,c&255]).replaceAll('+','-').replaceAll('/','_');
}
export function recipientAddress(value){
 if(typeof value!=='string'||! /^[A-Za-z0-9_-]{48}$/.test(value))throw Error('invalid_recipient');
 const b=Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
 if(![0x11,0x51].includes(b[0])||b[1]!==0||crc(b.slice(0,34))!==((b[34]<<8)|b[35]))throw Error('invalid_recipient');
 const a='0:'+b.slice(2,34).map(x=>x.toString(16).padStart(2,'0')).join('');
 if(!validRaw(a)||a===USDT_MASTER)throw Error('invalid_recipient');
 return a;
}
export function usdtAtomic(value){
 if(typeof value!=='string'||! /^(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,6})?$/.test(value))throw Error('invalid_amount');
 const [w,f='']=value.split('.');const n=BigInt(w)*1000000n+BigInt(f.padEnd(6,'0'));
 if(n<=0n)throw Error('invalid_amount');return n;
}
// Single ordinary cell, without index or CRC32C; top-up bit follows BOC rules.
export function transferBody({sender,recipient,amount,queryId,memo=''}){
 if(!validRaw(sender)||!validRaw(recipient)||sender===recipient||recipient===USDT_MASTER||typeof amount!=='bigint'||amount<=0n||amount>=2n**120n||typeof queryId!=='bigint'||queryId<0n||queryId>=2n**64n)throw Error('invalid_transfer');
 const comment=new TextEncoder().encode(memo);if(comment.length>24)throw Error('memo_too_long');
 let bits='';const uint=(v,n)=>{const x=BigInt(v);if(x<0n||x>=2n**BigInt(n))throw Error('invalid_integer');bits+=x.toString(2).padStart(n,'0');};
 const coins=v=>{let len=0;for(let x=v;x>0n;x>>=8n)len++;uint(len,4);if(len)uint(v,len*8);};
 const addr=a=>{uint(2,2);uint(0,1);uint(0,8);uint(BigInt('0x'+a.slice(2)),256);};
 uint(0x0f8a7ea5,32);uint(queryId,64);coins(amount);addr(recipient);addr(sender);uint(0,1);coins(1n);uint(0,1);
 if(comment.length){uint(0,32);for(const byte of comment)uint(byte,8);}
 const size=bits.length;if(size>1023)throw Error('payload_too_large');
 if(size%8)bits=(bits+'1').padEnd(Math.ceil(size/8)*8,'0');
 const bytes=bits.match(/.{8}/g).map(b=>parseInt(b,2));
 const cell=[0,Math.floor(size/8)+Math.ceil(size/8),...bytes];
 return b64([0xb5,0xee,0x9c,0x72,1,1,1,1,0,cell.length,0,...cell]);
}
async function json(url,fetcher){
 const r=await fetcher(url,{credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('provider_unavailable');return r.json();
}
function atomic(v){if(typeof v==='number'&&Number.isSafeInteger(v)&&v>=0)v=String(v);if(typeof v!=='string'||! /^\d{1,36}$/.test(v))throw Error('invalid_balance');return BigInt(v);}
export async function prepareUsdtTransfer({sender,address,amount,memo='',fetcher=fetch,now=Date.now(),queryId=BigInt(now)}){
 if(!validRaw(sender))throw Error('invalid_sender');
 const recipient=recipientAddress(address),value=usdtAtomic(amount);
 if(recipient===sender)throw Error('same_address');
 const base='https://tonapi.io/v2/';
 const [getter,token,account]=await Promise.all([
  json(base+'blockchain/accounts/'+encodeURIComponent(USDT_MASTER)+'/methods/get_wallet_address?'+new URLSearchParams({args:sender}),fetcher),
  json(base+'accounts/'+encodeURIComponent(sender)+'/jettons/'+encodeURIComponent(USDT_MASTER),fetcher),
  json(base+'accounts/'+encodeURIComponent(sender),fetcher)
 ]);
 const wallet=getter?.decoded?.jetton_wallet_address??getter?.decoded?.jettonWalletAddress;
 if(getter?.success!==true||getter.exit_code!==0||!validRaw(wallet)||[sender,recipient,USDT_MASTER].includes(wallet)||token?.wallet_address?.address!==wallet||token?.jetton?.address!==USDT_MASTER||![6,'6'].includes(token.jetton.decimals))throw Error('jetton_unverified');
 if(atomic(token.balance)<value)throw Error('insufficient_usdt');
 if(account?.address!==sender||account.status!=='active'||atomic(account.balance)<BigInt(ATTACHED_NANO))throw Error('insufficient_ton');
 return {validUntil:Math.floor(now/1000)+180,network:'-239',from:sender,messages:[{address:friendlyAddress(wallet),amount:ATTACHED_NANO,payload:transferBody({sender,recipient,amount:value,queryId,memo})}]};
}
export function assertKeeperAccount(wallet,sender){
 if(!validRaw(sender)||wallet?.account?.chain!=='-239'||wallet.account.address!==sender||!['tonkeeper','tonkeeper-pro'].includes(wallet.device?.appName))throw Error('keeper_mismatch');
}
