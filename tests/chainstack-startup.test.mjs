import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
for(const [flag,url,expected] of [['false','',''],['true','','missing configuration'],['true','http://example.invalid/private-secret','probe failed']]){
 test('server startup '+flag+' '+(url?'invalid':'empty'),{timeout:10000},async()=>{
 const child=spawn(process.execPath,['server/sepolia-http.mjs'],{env:{...process.env,PORT:'0',HOST:'127.0.0.1',CHAINSTACK_STARTUP_PROBE:flag,CHAINSTACK_SEPOLIA_RPC_URL:url},stdio:['ignore','pipe','pipe']});
 let output='';
 child.stdout.on('data',d=>output+=d);
 child.stderr.on('data',d=>output+=d);
 try{
 for(let i=0;i<100;i++){if(/listening on port \d+/.test(output)&&(!expected||output.includes(expected)))break;await new Promise(r=>setTimeout(r,50))}
 const port=output.match(/listening on port (\d+)/)?.[1];
 assert.ok(port);
 if(expected)assert.ok(output.includes(expected));
 assert.ok(!output.includes('private-secret'));
 const response=await fetch('http://127.0.0.1:'+port+'/healthz');
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{status:'ok'});
 }finally{if(child.exitCode===null){const exited=once(child,'exit');child.kill();await exited}}
 });
}
