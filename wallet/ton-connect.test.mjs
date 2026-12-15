import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('./ton-connect.mjs', import.meta.url), 'utf8');
const origin = 'https://crypto-project-2026.onrender.com';
const payload = 'a'.repeat(64);
const embedded = { appName: 'tonkeeper', injected: true, embedded: true, jsBridgeKey: 'tonkeeper' };
const external = { appName: 'tonkeeper', universalLink: 'https://app.tonkeeper.com/ton-connect', bridgeUrl: 'https://bridge.tonapi.io/bridge' };

class Element {
  constructor(tag) { this.tagName = tag; this.children = []; this.handlers = {}; this.dataset = {}; this.style = {}; }
  append(...nodes) { for (const node of nodes) { this.children.push(node); if (typeof node === 'object') node.parentElement = this; } }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  addEventListener(name, handler) { this.handlers[name] = handler; }
  removeAttribute(name) { delete this[name]; }
  setAttribute(name, value) { this[name] = value; }
  querySelector() { return null; }
  insertAdjacentElement() {}
  remove() { this.parentElement.children = this.parentElement.children.filter(node => node !== this); }
}
async function scenario(wallets, { mobile = true, remote = false, recover = false, cancelStatus = 200, liveBridge = false, failRegistry = false, keeperUA = false } = {}) {
  const mount = new Element('div'), status = new Element('p');
  status.parentElement = new Element('div');
  const calls = [], requests = [], storage = new Map();
  let onWallet;
  let activeHandoff = recover;
  const oldPayload = 'e'.repeat(64);
  const oldLink = new URL(external.universalLink);
  oldLink.searchParams.set('id','f'.repeat(64));
  oldLink.searchParams.set('r',JSON.stringify({manifestUrl:origin+'/tonconnect-manifest.json',items:[{name:'ton_addr',network:'-239'},{name:'ton_proof',payload:oldPayload}]}));
  const connector = {
    wallet: null,
    onStatusChange(callback) { onWallet = callback; },
    pauseConnection() {}, unPauseConnection() {},
    connect(source, params) {
      calls.push({ source, params });
      if (source.jsBridgeKey) return;
      const link = new URL(external.universalLink);
      link.searchParams.set('id', 'b'.repeat(64));
      link.searchParams.set('r', JSON.stringify({ manifestUrl: origin + '/tonconnect-manifest.json', items: [{name:'ton_addr', network:'-239'}, {name:'ton_proof',payload}] }));
      return link.href;
    }
  };
  class UI {
    constructor() { this.connector = connector; this.connectionRestored = Promise.resolve(); this.connected = false; }
    setConnectionNetwork(network) { assert.equal(network, '-239'); }
    setConnectRequestParameters() {}
    async getWallets() { if (failRegistry) throw Error('registry unavailable'); return wallets; }
    async disconnect() {}
  }
  const json = data => ({ok:true,status:200,headers:{get:()=> 'application/json'},json:async()=>data});
  const context = vm.createContext({
    document: {getElementById: id => id==='ton-connect' ? mount : status, createElement: tag => new Element(tag), createTextNode: text => text, addEventListener() {}},
    window: {TON_CONNECT_UI:{TonConnectUI:UI},...(liveBridge?{tonkeeper:{tonconnect:{connect(){}}}}:{}),addEventListener(){},dispatchEvent(){}},
    navigator: {userAgent: keeperUA?'Android Tonkeeper':mobile?'Android':'Desktop'}, location:{origin},
    sessionStorage: {getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    fetch: async (path, options) => {
      requests.push({path, options});
      if(path.endsWith('manifest.json')) return json({url:origin,name:'Crypto Project 2026',iconUrl:'https://example.com/icon.png'});
      if(path.endsWith('/challenge')) return json({payload,expiresAt:Math.floor(Date.now()/1000)+300});
      if(path.endsWith('/verify')) return json({verified:true,scope:'signature_only',financialActivation:false,persisted:true});
      if(path.endsWith('/handoff') && options?.method==='POST' && JSON.parse(options.body).cancel) {
        if(cancelStatus===200) activeHandoff=false;
        return {...json({ok:cancelStatus===200}),ok:cancelStatus===200,status:cancelStatus};
      }
      return json(options?.method==='POST'?{ok:true}:activeHandoff?{link:oldLink.href,expiresAt:Date.now()+300000}:{link:null});
    },
    URL, AbortSignal, Event, setTimeout, clearTimeout, setInterval(){}, console:{info(){}}
  });
  vm.runInContext(source,context);
  // Await startup and its initial authenticated handoff read.
  await new Promise(resolve=>setImmediate(resolve));
  const button = mount.children.find(node=>node.tagName==='button');
  if(remote) mount.children[0].children[0].checked = true;
  const cancel = mount.children.find(node=>node.textContent==='Отменить запрос TON Proof');
  if(!recover) {
    assert.equal(button.disabled,false);
    await button.handlers.click();
  }
  return {calls,requests,connector,onWallet,status,button,cancel,oldPayload,mount,replace:mount.children.find(node=>node.textContent==='Заменить прежний запрос и подписать здесь')};
}

test('embedded mobile Tonkeeper uses local JS bridge and submits matching proof, not a deep link', async()=>{
  const result = await scenario([external, embedded]);
  assert.equal(result.calls.length,1);
  assert.equal(result.calls[0].source.jsBridgeKey,'tonkeeper');
  assert.equal(result.calls[0].params.tonProof,payload);
  assert.equal(result.requests.some(r=>r.path.endsWith('/handoff')&&r.options?.method==='POST'),false);
  assert.equal(result.requests.some(r=>r.path.endsWith('/verify')),false);
  result.onWallet({device:{appName:'tonkeeper'},account:{chain:'-239',address:'0:'+'c'.repeat(64)},connectItems:{tonProof:{proof:{payload,signature:'mock-signature'}}}});
  await new Promise(resolve=>setImmediate(resolve));
  const verify=result.requests.find(r=>r.path.endsWith('/verify'));
  assert.ok(verify);
  assert.equal(JSON.parse(verify.options.body).proof.payload,payload);
});

test('mobile without injected Tonkeeper continues the existing official remote handoff', async()=>{
  const result=await scenario([external,{appName:'other-wallet', injected:true, embedded:true, jsBridgeKey:'other'}]);
  assert.equal(result.calls.length,1);
  assert.equal(result.calls[0].source.universalLink,external.universalLink);
  assert.equal(result.calls[0].params.tonProof,payload);
  assert.ok(result.requests.some(r=>r.path.endsWith('/handoff')&&r.options?.method==='POST'));
});

test('desktop injected Tonkeeper still uses its JS bridge',async()=>{
  const result=await scenario([{...embedded,embedded:false},external],{mobile:false});
  assert.equal(result.calls[0].source.jsBridgeKey,'tonkeeper');
});

test('desktop explicitly choosing remote still gets a remote link',async()=>{
  const result=await scenario([embedded,external],{mobile:false,remote:true});
  assert.equal(result.calls[0].source.universalLink,external.universalLink);
});

test('mobile prefers embedded Tonkeeper over a non-embedded injected wallet and refuses stale proof',async()=>{
  const result=await scenario([{...embedded,appName:'tonkeeper-pro',jsBridgeKey:'tonkeeperPro',embedded:false},embedded,external]);
  assert.equal(result.calls.length,1);
  assert.equal(result.calls[0].source.jsBridgeKey,'tonkeeper');
  result.onWallet({device:{appName:'tonkeeper'},account:{chain:'-239',address:'0:'+'c'.repeat(64)},connectItems:{tonProof:{proof:{payload:'d'.repeat(64),signature:'mock-stale'}}}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(result.requests.some(r=>r.path.endsWith('/verify')),false);
});

test('recovered remote handoff can be cancelled before starting a fresh embedded signature',async()=>{
  const result=await scenario([external,embedded],{recover:true});
  assert.equal(result.button.disabled,true);
  assert.equal(result.cancel.hidden,false);
  await result.cancel.handlers.click();
  await new Promise(resolve=>setImmediate(resolve));
  const cancellation=result.requests.find(r=>r.path.endsWith('/handoff')&&r.options?.method==='POST');
  assert.deepEqual(JSON.parse(cancellation.options.body),{cancel:true,payload:result.oldPayload});
  assert.equal(result.button.disabled,false);
  await result.button.handlers.click();
  assert.equal(result.calls.length,1);
  assert.equal(result.calls[0].source.jsBridgeKey,'tonkeeper');
});

test('failed cancellation keeps the recovered request locked and permits retry',async()=>{
  const result=await scenario([embedded],{recover:true,cancelStatus:503});
  await result.cancel.handlers.click();
  assert.equal(result.button.disabled,true);
  assert.equal(result.cancel.hidden,false);
  assert.equal(result.cancel.disabled,false);
  assert.match(result.status.textContent,/не подтвердил отмену/);
  assert.equal(result.calls.length,0);
});

test('embedded Tonkeeper proof with noncanonical device appName still reaches cryptographic verification', async()=>{
  const result = await scenario([external, embedded]);
  result.onWallet({device:{appName:'Tonkeeper'},account:{chain:'-239',address:'0:'+'c'.repeat(64)},connectItems:{tonProof:{proof:{payload,signature:'mock-signature'}}}});
  await new Promise(resolve=>setImmediate(resolve));
  const verify = result.requests.find(r=>r.path.endsWith('/verify'));
  assert.ok(verify, 'unsigned SDK appName metadata must not block a matching proof');
  assert.equal(JSON.parse(verify.options.body).proof.payload,payload);
});

test('missing device appName cannot bypass nonce matching or mainnet checks', async()=>{
  const result = await scenario([embedded]);
  const account = {chain:'-239',address:'0:'+'c'.repeat(64)};
  result.onWallet({account,connectItems:{tonProof:{proof:{payload:'d'.repeat(64),signature:'mock-stale'}}}});
  result.onWallet({account:{...account,chain:'-3'},connectItems:{tonProof:{proof:{payload,signature:'mock-testnet'}}}});
  result.onWallet({account,connectItems:{}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(result.requests.some(r=>r.path.endsWith('/verify')),false);
  result.onWallet({account,connectItems:{tonProof:{proof:{payload,signature:'mock-signature'}}}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(result.requests.filter(r=>r.path.endsWith('/verify')).length,1);
});

test('live Tonkeeper JS bridge works without the wallet registry and never creates a remote link',async()=>{
  const r=await scenario([], {liveBridge:true,failRegistry:true});
  assert.equal(r.calls.length,1);
  assert.equal(r.calls[0].source.jsBridgeKey,'tonkeeper');
  assert.equal(r.calls[0].params.tonProof,payload);
  assert.equal(r.requests.some(x=>x.path.endsWith('/handoff')&&x.options?.method==='POST'),false);
});
test('mobile Tonkeeper replaces recovered remote link in one action and requests local proof',async()=>{
  const r=await scenario([], {liveBridge:true,recover:true,failRegistry:true});
  assert.equal(r.mount.children.find(n=>n.tagName==='a').hidden,true);
  assert.equal(r.replace.hidden,false);
  await r.replace.handlers.click();
  assert.equal(r.calls.length,1);
  assert.equal(r.calls[0].source.jsBridgeKey,'tonkeeper');
  assert.equal(r.requests.filter(x=>x.path.endsWith('/challenge')).length,1);
  const cancelled=r.requests.find(x=>x.path.endsWith('/handoff')&&x.options?.method==='POST');
  assert.deepEqual(JSON.parse(cancelled.options.body),{cancel:true,payload:r.oldPayload});
});
test('identified Tonkeeper webview without bridge does not relaunch itself',async()=>{
  const r=await scenario([external], {keeperUA:true});
  assert.equal(r.calls.length,0);
  assert.match(r.status.textContent,/Повторное открытие приложения заблокировано/);
});
test('ordinary mobile browser offers native wallet link before HTTPS fallback',async()=>{
  const r=await scenario([external]);
  const links=r.mount.children.filter(n=>n.tagName==='a'&&!n.hidden);
  assert.equal(links.length,2);
  assert.match(links[0].href,/^tonkeeper-tc:\/\//);
  assert.match(links[1].href,/^https:\/\/app\.tonkeeper\.com\/ton-connect/);
});

test('successful registered TON signature disables repeated signing and survives disconnect events',async()=>{
 const r=await scenario([embedded]);
 const address='0:eabaeadeab46e1caf633b5cab6d8f9939ff5a4055a6dcf2a0f4fe54c437c24c8';
 r.onWallet({account:{chain:'-239',address},connectItems:{tonProof:{proof:{payload,signature:'mock-signature'}}}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(r.button.disabled,true);
 assert.equal(r.button.hidden,true);
 assert.match(r.status.textContent,/Повторная подпись не требуется/);
 r.onWallet(null);
 await r.button.handlers.click();
 assert.match(r.status.textContent,/Владение TON подтверждено/);
 assert.equal(r.requests.filter(x=>x.path.endsWith('/challenge')).length,1);
});
