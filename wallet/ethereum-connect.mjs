const API='/api/account/ethereum/';
const OWNER_ADDRESS='0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59';
async function post(path,body,fetcher=fetch){
 const response=await fetcher(API+path,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json','accept':'application/json'},body:JSON.stringify(body),cache:'no-store'});
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data)throw Error(data?.error||'wallet_request_failed');
 return data;
}
export async function discoverEthereumProvider(target=globalThis){
 const providers=new Set();
 const listener=event=>{const p=event.detail?.provider;if(event.detail?.info?.rdns!=='io.metamask'&&p?.isMetaMask!==true&&typeof p?.request==='function')providers.add(p);};
 target.addEventListener?.('eip6963:announceProvider',listener);
 try{
  if(typeof target.dispatchEvent==='function')target.dispatchEvent(new Event('eip6963:requestProvider'));
  await new Promise(resolve=>setTimeout(resolve,300));
 }finally{target.removeEventListener?.('eip6963:announceProvider',listener);}
 if(providers.size===1)return [...providers][0];
 if(providers.size>1)throw Error('Multiple Ethereum providers detected; select one wallet in the browser');
 return target.ethereum?.isMetaMask === true ? undefined : target.ethereum;
}
export async function connectEthereumOwner({provider,fetcher=fetch}={}){
 provider=provider??await discoverEthereumProvider();
 if(!provider||typeof provider.request!=='function')throw Error('A compatible non-MetaMask EIP-1193 wallet is not available');
 const accounts=await provider.request({method:'eth_requestAccounts'});
 if(!Array.isArray(accounts)||accounts.length!==1||!/^0x[0-9a-fA-F]{40}$/.test(accounts[0]))throw Error('Select exactly one Ethereum account');
 const chain=await provider.request({method:'eth_chainId'});
 if(chain!=='0x1')throw Error('Switch your wallet to Ethereum Mainnet');
 const address=accounts[0];
 if(address.toLowerCase()!==OWNER_ADDRESS)throw Error('Connected wallet does not match the designated project owner address');
 const challenge=await post('challenge',{address},fetcher);
 if(typeof challenge.message!=='string'||!Number.isSafeInteger(challenge.expiresAt))throw Error('Invalid server challenge');
 // personal_sign signs a one-time message only. No transaction, token approval or transfer is requested.
 const signature=await provider.request({method:'personal_sign',params:[challenge.message,address]});
 if(typeof signature!=='string'||!/^0x[0-9a-fA-F]{130}$/.test(signature))throw Error('Wallet returned an invalid signature');
 const result=await post('verify',{address,signature},fetcher);
 if(result.verified!==true||result.financialActivation!==false)throw Error('Server did not confirm wallet ownership');
 return {address,verified:true,scope:result.scope,persisted:result.persisted===true};
}
