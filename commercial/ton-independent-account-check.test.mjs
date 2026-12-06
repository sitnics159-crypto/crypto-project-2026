import {test} from 'node:test';
import assert from 'node:assert/strict';
import {crossCheckTonRecipient} from './ton-independent-account-check.mjs';
const hash='ab'.repeat(32),message='cd'.repeat(32),recipient='0:'+'ef'.repeat(32);
const fixture={hash,account:{address:recipient},success:true,aborted:false,in_msg:{hash:message,destination:{address:recipient},bounced:false}};
test('recipient cross-check fails closed',async()=>{
 const check=(data)=>crossCheckTonRecipient(hash,recipient,message,{fetcher:async()=>new Response(JSON.stringify(data))});
 assert.equal(await check(fixture),true);
 for(const data of [{...fixture,hash:message},{...fixture,success:false},{...fixture,aborted:true},{...fixture,account:{address:'0:'+hash}},{...fixture,in_msg:{...fixture.in_msg,hash}},{...fixture,in_msg:{...fixture.in_msg,bounced:true}},{...fixture,in_msg:{...fixture.in_msg,destination:{address:'0:'+hash}}}])assert.equal(await check(data),false);
 assert.equal(await crossCheckTonRecipient(hash,recipient,message,{fetcher:async()=>new Response('',{status:429})}),false);
 assert.equal(await crossCheckTonRecipient(hash,recipient,message,{fetcher:async()=>new Response('{')}),false);
});
