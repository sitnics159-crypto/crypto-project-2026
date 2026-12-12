import {connectEthereumOwner} from './ethereum-connect.mjs';
export async function connectExternalOwner({UniversalProvider,renderQr,projectId,onUri=()=>{},onPaired=()=>{}}){
 if(!/^[a-f0-9]{32}$/i.test(projectId))throw Error('WalletConnect configuration unavailable');
 const sdk=await UniversalProvider.init({projectId,metadata:{name:'Crypto Project 2026',description:'Ethereum ownership proof only',url:location.origin,icons:[]}});
 const display=uri=>{if(typeof uri==='string'&&uri.startsWith('wc:')){onUri(uri);renderQr(uri);}};
 sdk.on('display_uri',display);
 try{
  if(sdk.session)await sdk.disconnect();
  const session=await sdk.connect({namespaces:{eip155:{chains:['eip155:1'],methods:['personal_sign'],events:['accountsChanged','chainChanged']}}});
  const ns=session?.namespaces?.eip155;
  if(!ns||ns.methods?.length!==1||ns.methods[0]!=='personal_sign')throw Error('Unexpected wallet permissions');
  if(/metamask/i.test(session.peer?.metadata?.name??''))throw Error('MetaMask is paused');
  const accounts=(ns.accounts??[]).filter(a=>/^eip155:1:0x[a-f0-9]{40}$/i.test(a)).map(a=>a.split(':')[2]);
  if(accounts.length!==1)throw Error('Select exactly one Ethereum Mainnet account');
  onPaired();
  const provider={request:async({method,params})=>{
   if(method==='eth_requestAccounts')return accounts;
   if(method==='eth_chainId')return '0x1';
   if(method==='personal_sign')return sdk.request({method,params},'eip155:1');
   throw Error('Method not permitted');
  }};
  return await connectEthereumOwner({provider});
 }finally{
  sdk.removeListener?.('display_uri',display);
  if(sdk.session)await sdk.disconnect().catch(()=>{});
 }
}
