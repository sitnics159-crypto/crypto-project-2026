import { test } from 'node:test';
import assert from 'node:assert/strict';
import { walletReturnRequested, accountEntryURL, rememberWalletReturn, resetWalletReturn, takeWalletReturn, verifiedGoogleSession, androidChromeIntent } from '../account/browser-auth.mjs';

const origin='https://crypto-project-2026.onrender.com';
function storage() {
  const map=new Map();
  return { getItem:key=>map.get(key) ?? null, setItem:(key,value)=>map.set(key,value), removeItem:key=>map.delete(key) };
}
test('only the fixed wallet destination is accepted; never a redirect URL',()=>{
  assert.equal(walletReturnRequested('?next=wallet'),true);
  assert.equal(walletReturnRequested('?next=wallet&utm_source=tonkeeper'),true);
  for(const search of ['', '?next=https://attacker.example/', '?next=//attacker.example/', '?next=wallet&next=wallet', '?next=wallet&next=other']){
    assert.equal(walletReturnRequested(search),false,search);
  }
  assert.equal(accountEntryURL(origin,true),origin+'/account?next=wallet');
  assert.equal(accountEntryURL(origin,false),origin+'/account');
});
test('wallet intent survives the unchanged OAuth callback and is consumed only once',()=>{
  const s=storage();
  assert.equal(rememberWalletReturn('?next=wallet',s),true);
  assert.equal(rememberWalletReturn('',s),true);
  assert.equal(takeWalletReturn(s),true);
  assert.equal(rememberWalletReturn('?next=wallet',s),true);
  assert.equal(takeWalletReturn(s),false);
  assert.equal(rememberWalletReturn('',s),false);
  resetWalletReturn(s,true);
  assert.equal(takeWalletReturn(s),true);
  resetWalletReturn(s);
  assert.equal(takeWalletReturn(s),false);
});
test('disabled storage fails to explicit navigation rather than retrying indefinitely',()=>{
  const s={getItem(){throw Error('disabled');},setItem(){throw Error('disabled');}};
  assert.equal(rememberWalletReturn('?next=wallet',s),true);
  assert.equal(takeWalletReturn(s),false);
  assert.equal(takeWalletReturn(undefined),false);
  resetWalletReturn(s);
});
test('a missing, unverified, mismatched or banned managed session never enables automatic return',()=>{
  const user={id:'alice',email:'alice@example.invalid',emailVerified:true};
  assert.equal(verifiedGoogleSession({user,session:{userId:'alice'}}),true);
  for(const data of [undefined,null,{user},{user,session:{userId:'bob'}},{user:{...user,emailVerified:false},session:{userId:'alice'}},{user:{...user,banned:true},session:{userId:'alice'}},{user:{...user,id:''},session:{userId:''}}]){
    assert.equal(verifiedGoogleSession(data),false);
  }
});
test('Android Chrome handoff includes only the fixed HTTPS account URL and safe same-origin fallback',()=>{
  const href=androidChromeIntent(origin,true,'Android 11; Tonkeeper');
  assert.equal(href,'intent://crypto-project-2026.onrender.com/account?next=wallet#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url='+encodeURIComponent(origin+'/account?next=wallet')+';end');
  assert.equal(androidChromeIntent(origin,false,'iPhone'),null);
  assert.equal(androidChromeIntent('http://localhost:8765',true,'Android'),null);
});
