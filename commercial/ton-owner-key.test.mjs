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
