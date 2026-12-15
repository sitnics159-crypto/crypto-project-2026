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
async function scenario(wallets, { mobile = true, remote = false } = {}) {
  const mount = new Element('div'), status = new Element('p');
  status.parentElement = new Element('div');
  const calls = [], requests = [], storage = new Map();
  let onWallet;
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
    async getWallets() { return wallets; }
    async disconnect() {}
  }
  const json = data => ({ok:true,status:200,headers:{get:()=> 'application/json'},json:async()=>data});
  const context = vm.createContext({
    document: {getElementById: id => id==='ton-connect' ? mount : status, createElement: tag => new Element(tag), createTextNode: text => text, addEventListener() {}},
    window: {TON_CONNECT_UI:{TonConnectUI:UI},addEventListener(){},dispatchEvent(){}},
    navigator: {userAgent: mobile?'Android':'Desktop'}, location:{origin},
    sessionStorage: {getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},
    fetch: async (path, options) => {
      requests.push({path, options});
      if(path.endsWith('manifest.json')) return json({url:origin,name:'Crypto Project 2026',iconUrl:'https://example.com/icon.png'});
      if(path.endsWith('/challenge')) return json({payload,expiresAt:Math.floor(Date.now()/1000)+300});
      if(path.endsWith('/verify')) return json({verified:true,scope:'signature_only',financialActivation:false,persisted:true});
      return json(options?.method==='POST'?{ok:true}:{link:null});
    },
    URL, AbortSignal, Event, setTimeout, clearTimeout, setInterval(){}, console:{info(){}}
  });
  vm.runInContext(source,context);
  // Await startup and its initial authenticated handoff read.
  await new Promise(resolve=>setImmediate(resolve));
  const button = mount.children.find(node=>node.tagName==='button');
  if(remote) mount.children[0].children[0].checked = true;
  assert.equal(button.disabled,false);
  await button.handlers.click();
  return {calls,requests,connector,onWallet,status};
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
