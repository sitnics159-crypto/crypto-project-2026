import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Wallet} from 'ethers';
import {createEthereumWalletChallenges} from './payment-wallet-verifier.mjs';
test('genuine EIP-191 signatures prove ownership and reject foreign signatures',async()=>{
 const wallet=Wallet.createRandom(), foreign=Wallet.createRandom();
 const c=await createEthereumWalletChallenges({origin:'https://example.com'});
 const a=c.issue(wallet.address,'session');
 const signature=await wallet.signMessage(a.message);
 assert.equal(await c.consume(a.nonce,signature,'session'),wallet.address.toLowerCase());
 assert.equal(await c.consume(a.nonce,signature,'session'),null);
 const b=c.issue(wallet.address,'session');
 assert.equal(await c.consume(b.nonce,await foreign.signMessage(b.message),'session'),null);
 const d=c.issue(wallet.address,'session');
 assert.equal(await c.consume(d.nonce,await wallet.signMessage(d.message+'changed'),'session'),null);
});

test('server session rotates and binds payments to genuine signer',async()=>{
 const {createWalletSessions}=await import('./payment-wallet-session.mjs');
 const wallet=Wallet.createRandom();
 let now=1000,calls=0;
 const s=await createWalletSessions({origin:'https://example.com',clock:()=>now,paymentService:{async confirmForPayer(id,hash,payer){calls++;assert.equal(payer,wallet.address.toLowerCase());return true;}}});
 const id=s.create(),foreign=s.create(),a=s.issue(id,wallet.address),sig=await wallet.signMessage(a.message);
 assert.equal(await s.confirm(id,'invoice','hash'),false);
 assert.equal(await s.authenticate(foreign,a.nonce,sig),null);
 const authenticated=await s.authenticate(id,a.nonce,sig);
 assert.ok(authenticated);assert.notEqual(authenticated,id);
 assert.equal(await s.confirm(id,'invoice','hash'),false);
 assert.equal(await s.confirm(authenticated,'invoice','hash'),true);
 now+=900000;
 assert.equal(await s.confirm(authenticated,'invoice','hash'),false);
 assert.equal(calls,1);
});

test('wallet cookies are secure, host-only and reject ambiguous values',async()=>{
 const {sessionCookie,clearSessionCookie,readSessionCookie}=await import('./payment-session-cookie.mjs');
 const id='a'.repeat(64),name='__Host-wallet_session';
 const cookie=sessionCookie(id);
 for(const attr of ['Path=/','Secure','HttpOnly','SameSite=Strict','Max-Age=900']) assert.ok(cookie.split('; ').includes(attr));
 assert.ok(!/domain=/i.test(cookie));
 assert.equal(readSessionCookie('other=1; '+name+'='+id),id);
 assert.equal(readSessionCookie(name+'='+id+'; '+name+'='+id),null);
 assert.equal(readSessionCookie(name+'=invalid'),null);
 assert.equal(readSessionCookie(undefined),null);
 assert.throws(()=>sessionCookie('bad'));
 assert.ok(clearSessionCookie().includes('Max-Age=0'));
});

test('HTTP wallet routes reject cross-origin requests and rotate session cookie',async()=>{
 const {createWalletSessions}=await import('./payment-wallet-session.mjs');
 const {createWalletSessionHttp}=await import('./payment-session-http.mjs');
 const origin='https://example.com',wallet=Wallet.createRandom();
 const sessions=await createWalletSessions({origin,paymentService:{}});
 const handle=createWalletSessionHttp({sessions,origin});
 const request=(path,body={},cookie='',source=origin)=>handle({method:'POST',path,body,headers:{origin:source,'content-type':'application/json',cookie}});
 assert.equal((await request('/sandbox/session',{},'','https://foreign.example')).status,403);
 assert.equal((await request('/sandbox/challenge')).status,401);
 const start=await request('/sandbox/session');assert.equal(start.status,201);
 const cookie=start.headers['set-cookie'].split(';')[0];
 const challenge=await request('/sandbox/challenge',{address:wallet.address},cookie);assert.equal(challenge.status,200);
 const signature=await wallet.signMessage(challenge.body.message);
 const auth=await request('/sandbox/authenticate',{nonce:challenge.body.nonce,signature},cookie);
 assert.equal(auth.status,200);
 const next=auth.headers['set-cookie'].split(';')[0];assert.notEqual(next,cookie);
 assert.equal((await request('/sandbox/authenticate',{nonce:challenge.body.nonce,signature},cookie)).status,401);
 const logout=await request('/sandbox/logout',{},next);assert.equal(logout.status,200);
 assert.ok(logout.headers['set-cookie'].includes('Max-Age=0'));
});
