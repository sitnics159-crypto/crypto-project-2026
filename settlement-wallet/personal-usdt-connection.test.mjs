import test from 'node:test';
import assert from 'node:assert/strict';
import {friendlyAddress} from './personal-usdt-transfer.mjs';

test('saved TON Proof can reconnect the same Tonkeeper address without a proof challenge or transfer',async()=>{
 const owner='0:'+'12'.repeat(32),other='0:'+'34'.repeat(32);
 const ids=['personal-ton-watch-start','personal-ton-watch-cancel','personal-ton-watch-open','personal-ton-watch-fallback','personal-ton-watch-status','personal-usdt-payment','personal-usdt-status','personal-usdt-preview','personal-usdt-send','personal-usdt-receive','personal-usdt-recipient','personal-usdt-amount','personal-usdt-memo','personal-usdt-connect','personal-usdt-connection'];
 const elements=Object.fromEntries(ids.map(id=>[id,{dataset:{},value:'',disabled:true,textContent:'',handlers:{},addEventListener(event,callback){this.handlers[event]=callback;}}]));
 const get=id=>elements[id];
 get('personal-usdt-payment').dataset={owner,verified:'true'};
 get('personal-ton-watch-status').dataset={proofPersisted:'true'};
 get('personal-ton-watch-status').textContent='TON Proof saved';
 const original={document:globalThis.document,window:globalThis.window,location:globalThis.location,fetch:globalThis.fetch};
 let challenges=0,sends=0,disconnects=0,modal=0,parameters='old',onChange,instance;
 const wallet=address=>({account:{address,chain:'-239'},device:{appName:'tonkeeper'}});
 class TonConnectUI{
  constructor(){instance=this;this.connector={wallet:wallet(other),unPauseConnection(){},onStatusChange(cb){onChange=cb;return ()=>{};},async disconnect(){disconnects++;this.wallet=null;onChange?.(null);}};this.connectionRestored=Promise.resolve(true);}
  setConnectionNetwork(n){assert.equal(n,'-239');}
  setConnectRequestParameters(value){parameters=value;}
  async openSingleWalletModal(name){assert.equal(name,'tonkeeper');modal++;}
  async sendTransaction(){sends++;throw Error('must not send');}
 }
 try{
  globalThis.document={getElementById:get,addEventListener(){}};
  globalThis.window={TON_CONNECT_UI:{TonConnectUI},addEventListener(){}};
  globalThis.location={origin:'https://cryptos-wallet2027.onrender.com'};
  globalThis.fetch=async()=>{challenges++;throw Error('must not request proof or network');};
  await import('./personal-ton-watch-ui.mjs');
  assert.equal(get('personal-usdt-receive').value,friendlyAddress(owner,false));
  await get('personal-usdt-connect').handlers.click();
  assert.equal(disconnects,1);assert.equal(modal,1);assert.equal(parameters,null);
  instance.connector.wallet=wallet(other);onChange(instance.connector.wallet);
  assert.match(get('personal-usdt-connection').textContent,/другой аккаунт/);
  assert.equal(get('personal-usdt-send').disabled,true);
  instance.connector.wallet=wallet(owner);onChange(instance.connector.wallet);
  assert.match(get('personal-usdt-connection').textContent,/Tonkeeper подключён к подтверждённому/);
  await get('personal-usdt-connect').handlers.click();
  assert.equal(disconnects,1);assert.equal(modal,1);
  assert.equal(challenges,0);assert.equal(sends,0);
  assert.equal(get('personal-ton-watch-status').textContent,'TON Proof saved');
  assert.equal(get('personal-ton-watch-status').dataset.proofPersisted,'true');
 }finally{Object.assign(globalThis,original);}
});
