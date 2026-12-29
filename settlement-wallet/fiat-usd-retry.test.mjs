import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createFiatOwnerService } from './fiat-usd-neon-store.mjs';
const {subtle}=webcrypto;
async function keypair(){const pair=await subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);return {...pair,jwk:await subtle.exportKey('jwk',pair.publicKey)};}
function fixture(){
 let saved=null, inserts=0;const used=new Set();
 const service=createFiatOwnerService({withTransaction:fn=>fn({query:async(sql,args)=>{
 if(sql.includes('SELECT public_key'))return {rows:saved?[{public_key:saved}]:[]};
 if(sql.includes('INSERT INTO personal_wallet.fiat_usd_owner_keys')){assert.equal(saved,null);saved=JSON.parse(args[1]);inserts++;}
 else if(sql.includes('INSERT INTO personal_wallet.fiat_usd_consumed_challenges')){assert(!used.has(args[0]));used.add(args[0]);}
 else if(!sql.includes('UPDATE personal_wallet.fiat_usd_owner_keys'))throw Error('Unexpected query');
 return {rows:[]};
 }})});
 return {service,get inserts(){return inserts;}};
}
async function payload(service, pair, mode='enroll', ownerId='owner',sessionId='session'){
 const {challenge}=service.issue(ownerId,sessionId,mode);
 const signature=Buffer.from(await subtle.sign({name:'ECDSA',hash:'SHA-256'},pair.privateKey,new TextEncoder().encode(challenge))).toString('base64url');
 return {ownerId,sessionId,mode,challenge,signature,...(mode==='enroll'?{publicKey:pair.jwk}:{})};
}
test('same key enrollment is retryable, still requires a fresh real signature',async()=>{
 const f=fixture(),k=await keypair(),s=f.service;
 const first=await payload(s,k);
 assert.equal((await s.confirm(first)).ownerSignatureVerified,true);
 assert.equal(await s.confirm(first),null);
 const next=await payload(s,k);
 const result=await s.confirm(next);
 assert.equal(result.ownerSignatureVerified,true);assert.equal(result.financialActivation,false);assert.equal(f.inserts,1);
 assert.equal((await s.confirm(await payload(s,k,'verify'))).ownerSignatureVerified,true);
});
test('a different key, invalid signature and wrong session never replace owner key',async()=>{
 const f=fixture(),k=await keypair(),other=await keypair(),s=f.service;
 await s.confirm(await payload(s,k));
 assert.equal(await s.confirm(await payload(s,other)),null);
 const forged=await payload(s,other);forged.publicKey=k.jwk;
 assert.equal(await s.confirm(forged),null);
 const wrong=await payload(s,k,'verify');
 assert.equal(await s.confirm({...wrong,sessionId:'wrong'}),null);
 assert.equal(f.inserts,1);
 assert.equal((await s.confirm(await payload(s,k,'verify'))).ownerSignatureVerified,true);
});