import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {verifySandboxWebhook} from './sandbox-webhook-signature.mjs';
test('sandbox signature accepts exact raw bytes and rejects invalid inputs',()=>{
 const key=Buffer.alloc(32,7),body=Buffer.from('{"event":"fixture"}'),timestamp='1796238000',now=Number(timestamp);
 const signature=createHmac('sha256',key).update('crypto-sandbox-webhook-v1.').update(timestamp).update('.').update(body).digest('hex');
 const input={key,body,timestamp,now,signature};
 assert.equal(verifySandboxWebhook(input),true);
 for(const change of [{body:Buffer.from('{"event":"other"}')},{key:Buffer.alloc(32,8)},{signature:'00'.repeat(32)},{signature:''},{timestamp:'1796238001'},{now:now+301},{now:now-301},{body:Buffer.alloc(262145)},{key:Buffer.alloc(16)}])assert.equal(verifySandboxWebhook({...input,...change}),false);
});
