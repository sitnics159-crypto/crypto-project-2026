// Bitcoin mainnet only. Never stores keys or signs on the server.
export const BTC_SCOPE='bip122:000000000019d6689c085ae165831e93';
const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const bech='qpzry9x8gf2tvdw0s3jn54khce6mua7l';
export function parseBtcAmount(value){
 const s=String(value).trim();
 if(!/^(0|[1-9][0-9]{0,7})(\.[0-9]{1,8})?$/.test(s))throw Error('amount');
 const [whole,fraction='']=s.split('.');
 const sats=BigInt(whole)*100000000n+BigInt(fraction.padEnd(8,'0'));
 if(sats<=0n||sats>2100000000000000n)throw Error('amount');
 return sats;
}
export async function validateBtcAddress(value,cryptoImpl=globalThis.crypto){
 const address=String(value).trim();
 if(address.length>90)throw Error('address');
 if(/^bc1/i.test(address)){
  if(address!==address.toLowerCase()&&address!==address.toUpperCase())throw Error('address');
  const a=address.toLowerCase(),words=[...a.slice(3)].map(c=>bech.indexOf(c));
  if(words.length<8||words.some(v=>v<0))throw Error('address');
  let check=1;
  for(const v of [3,3,0,2,3,...words]){
   const top=check>>>25;check=((check&0x1ffffff)<<5)^v;
   [0x3b6a57b2,0x26508e6d,0x1ea119fa,0x3d4233dd,0x2a1462b3].forEach((g,i)=>{if((top>>>i)&1)check^=g;});
  }
  const version=words[0];let bits=0,acc=0,bytes=0;
  for(const v of words.slice(1,-6)){acc=(acc<<5)|v;bits+=5;if(bits>=8){bits-=8;bytes++;}}
  if(bits>=5||((acc<<(8-bits))&255)!==0||version>16||bytes<2||bytes>40||
    (version===0?(check!==1||![20,32].includes(bytes)):check!==0x2bc830a3))throw Error('address');
  return a;
 }
 if(!/^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(address))throw Error('address');
 let n=0n;for(const c of address)n=n*58n+BigInt(alphabet.indexOf(c));
 let hex=n.toString(16);if(hex.length%2)hex='0'+hex;
 const leading=address.match(/^1*/)[0].length,raw=new Uint8Array(leading+hex.length/2);
 for(let i=0;i<hex.length;i+=2)raw[leading+i/2]=parseInt(hex.slice(i,i+2),16);
 if(raw.length!==25||![0,5].includes(raw[0]))throw Error('address');
 const hash=new Uint8Array(await cryptoImpl.subtle.digest('SHA-256',await cryptoImpl.subtle.digest('SHA-256',raw.slice(0,21))));
 if(!raw.slice(21).every((x,i)=>x===hash[i]))throw Error('address');
 return address;
}
export async function assertBtcSession(client,owner){
 const session=await client.getSession();
 const accounts=session?.sessionScopes?.[BTC_SCOPE]?.accounts;
 if(!Array.isArray(accounts)||!accounts.includes(BTC_SCOPE+':'+owner))throw Error('account');
}
export async function submitBtcTransfer(client,owner,recipient,amount){
 const from=await validateBtcAddress(owner),to=await validateBtcAddress(recipient),sats=parseBtcAmount(amount);
 if(from===to)throw Error('self');
 await assertBtcSession(client,from);
 // Explicit account and scope match the official MetaMask Bitcoin adapter's sendTransfer RPC.
 const result=await client.invokeMethod({scope:BTC_SCOPE,request:{method:'sendTransfer',params:{recipients:[{address:to,amount:sats.toString()}],account:{address:from}}}});
 if(!/^[a-f0-9]{64}$/i.test(result?.txid||''))throw Error('unknown_result');
 return result.txid;
}
export function mountBtcPayment(root=document,loadWallet=()=>import('/account/wallet/personal/metamask-btc-bundle.mjs')){
 const panel=root.getElementById('personal-btc-payment');if(!panel)return;
 const get=id=>root.getElementById('personal-btc-'+id);
 const owner=panel.dataset.owner,verified=panel.dataset.verified==='true';
 const copy=get('copy'),receive=get('receive'),recipient=get('recipient'),amount=get('amount'),preview=get('preview'),send=get('send'),status=get('payment-status'),connect=get('payment-connect');
 let sdk=null,client=null,draft=null,busy=false;
 const update=()=>{connect.disabled=busy||!verified;preview.disabled=busy||!client;send.disabled=busy||!draft;recipient.disabled=busy;amount.disabled=busy;};
 const clear=()=>{draft=null;update();};
 if(verified)validateBtcAddress(owner).then(a=>{receive.value=a;copy.disabled=false;}).catch(()=>{status.textContent='Настроенный BTC-адрес недействителен.';});
 copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(receive.value);status.textContent='BTC-адрес скопирован. Выберите Bitcoin Mainnet на бирже.';}catch{receive.select();status.textContent='Скопируйте выделенный адрес вручную.';}});
 connect.addEventListener('click',async()=>{
  if(busy||!verified)return;busy=true;client=null;clear();
  try{
   await sdk?.close();sdk=null;
   const {openMetaMaskBitcoin}=await loadWallet();
   sdk=await openMetaMaskBitcoin({signal:new AbortController().signal});
   if(!sdk)throw Error('provider');
   const {accounts}=await sdk.wallet.features['bitcoin:connect'].connect({purposes:['payment']});
   if(!accounts?.some(a=>a.address===owner))throw Error('account');
   const candidate=sdk.wallet.client;
   if(typeof candidate?.invokeMethod!=='function'||typeof candidate?.getSession!=='function')throw Error('provider');
   await assertBtcSession(candidate,owner);
   client=candidate;status.textContent='MetaMask подключён к сохранённому адресу Bitcoin Mainnet. Подтвердите перевод отдельно.';
  }catch(e){client=null;try{await sdk?.close();}catch{}sdk=null;status.textContent=e?.message==='account'?'Выбран другой BTC-адрес или сеть. Перевод запрещён.':'MetaMask Bitcoin API недоступен или подключение отклонено. На телефоне откройте кабинет внутри MetaMask.';}
  finally{busy=false;update();}
 });
 for(const input of [recipient,amount])input.addEventListener('input',()=>{clear();status.textContent='Параметры изменены. Подготовьте перевод заново.';});
 preview.addEventListener('click',async()=>{
  if(busy||!client)return;busy=true;clear();
  try{const to=await validateBtcAddress(recipient.value),sats=parseBtcAmount(amount.value);if(to===owner)throw Error('self');await assertBtcSession(client,owner);draft={to,amount:amount.value.trim()};status.textContent='Получатель: '+to+' · '+sats.toString()+' sat. Комиссию и итоговую сумму покажет MetaMask перед подтверждением. Для биржи проверьте сеть и минимальный депозит.';}
  catch{status.textContent='Проверьте адрес Bitcoin Mainnet, сумму (до 8 знаков) и подключённый аккаунт.';}
  finally{busy=false;update();}
 });
 send.addEventListener('click',async()=>{
  if(busy||!draft||!client)return;
  const current=draft;busy=true;clear();
  try{const to=await validateBtcAddress(recipient.value);if(to!==current.to||amount.value.trim()!==current.amount)throw Error('changed');status.textContent='Подтвердите адрес, сумму и комиссию в MetaMask. Не закрывайте страницу.';const txid=await submitBtcTransfer(client,owner,to,current.amount);status.textContent='MetaMask вернул TXID: '+txid+'. Статус подтверждений проверьте в Bitcoin Mainnet.';const link=get('tx-link');link.href='https://mempool.space/tx/'+txid;link.hidden=false;}
  catch{status.textContent='Отправка не подтверждена приложением. Проверьте историю MetaMask перед повтором: операция могла быть отправлена.';}
  finally{busy=false;update();}
 });
 update();
}
if(typeof document!=='undefined')mountBtcPayment();
