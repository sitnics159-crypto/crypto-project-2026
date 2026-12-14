import test from 'node:test';
import assert from 'node:assert/strict';
import {OWNER} from './ton-owner-proof.mjs';
import {resolveTonOwnerKey} from './ton-owner-key.mjs';
const key='00'+'ab'.repeat(31);
function mock(a=key,b='0x'+key.slice(2),exit=0){
 return async (url,options)=>{
  assert.equal(options.redirect,'error');
  if(url.startsWith('https://tonapi.io/'))return new Response(JSON.stringify({public_key:a}));
  assert.equal(url,'https://toncenter.com/api/v2/runGetMethod');
  assert.equal(options.method,'POST');
  assert.deepEqual(JSON.parse(options.body),{address:OWNER,method:'get_public_key',stack:[]});
  return new Response(JSON.stringify({ok:true,result:{exit_code:exit,stack:[['num',b]]}}));
 };
}
test('matching keys with leading zero normalize',async()=>assert.equal((await resolveTonOwnerKey(OWNER,{fetcher:mock()})).toString('hex'),key));
test('mismatch fails closed',async()=>assert.rejects(resolveTonOwnerKey(OWNER,{fetcher:mock(key,'0x12')})));
test('failed getter fails closed',async()=>assert.rejects(resolveTonOwnerKey(OWNER,{fetcher:mock(key,'0x'+key,1)})));
test('invalid public key fails closed',async()=>assert.rejects(resolveTonOwnerKey(OWNER,{fetcher:mock('abc')})));
test('unknown address makes no request',async()=>assert.rejects(resolveTonOwnerKey('other',{fetcher:()=>assert.fail('unexpected request')})));
test('provider error fails closed',async()=>assert.rejects(resolveTonOwnerKey(OWNER,{fetcher:async()=>new Response('',{status:429})})));
test('zero key rejected',async()=>assert.rejects(resolveTonOwnerKey(OWNER,{fetcher:mock('0'.repeat(64),'0x0')})));

test('candidate active wallet without optional interfaces requires two matching keys',async()=>{const address='0:'+'a'.repeat(64);const fetcher=async(url,options)=>{if(url.endsWith('/publickey'))return Response.json({public_key:key});if(url.startsWith('https://tonapi.io/'))return Response.json({address,status:'active',is_wallet:true});assert.equal(JSON.parse(options.body).address,address);return Response.json({ok:true,result:{exit_code:0,stack:[['num','0x'+key]]}});};assert.equal((await resolveTonOwnerKey(address,{allowCandidate:true,fetcher})).toString('hex'),key);});
test('candidate non-active wallet is rejected without trusting claimed key',async()=>{const address='0:'+'a'.repeat(64);await assert.rejects(resolveTonOwnerKey(address,{allowCandidate:true,fetcher:async()=>Response.json({address,status:'uninit',is_wallet:false})}));});

test('candidate accepts case-insensitive provider address and large account metadata without relaxing key agreement',async()=>{const address='0:'+'a'.repeat(64);const fetcher=async(url)=>{if(url.endsWith('/publickey'))return Response.json({public_key:key});if(url.startsWith('https://tonapi.io/'))return Response.json({address:address.toUpperCase(),status:'active',is_wallet:true,metadata:'x'.repeat(20000)});return Response.json({ok:true,result:{exit_code:0,stack:[['num','0x'+key]]}});};assert.equal((await resolveTonOwnerKey(address,{allowCandidate:true,fetcher})).toString('hex'),key);});
