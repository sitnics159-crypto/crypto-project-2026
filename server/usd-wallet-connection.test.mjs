import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {installUsdWalletConnection} from './usd-wallet-connection.mjs';
const url='postgresql://usd_wallet_app_v2:fixture@ep-ancient-fog-bg5vp81z-pooler.c-9.eu-central-1.aws.neon.tech/neondb?sslmode=disable';
function fixture(overrides={},fail=false){
 const server=new EventEmitter();
 const state={closed:0,created:0};
 class Pool extends EventEmitter {
  constructor(options){super();state.created++;state.options=options;}
  async query(){if(fail)throw Error('fixture secret');return {rows:[{identity_ok:true,schema_ok:true,schema_safe:true,tables_ok:true,role_safe:true,...overrides}]};}
  async end(){state.closed++;}
 }
 return {server,state,Pool};
}
test('missing or invalid configuration never opens a pool',async()=>{
 const f=fixture();
 for(const connectionString of [undefined,'invalid',url.replace(':fixture',''),url.replace('usd_wallet_app_v2','neondb_owner'),url.replace('neon.tech','example.org')])assert.equal(await installUsdWalletConnection({...f,connectionString}),null);
 assert.equal(f.state.created,0);
});
test('enforces verified TLS and closes on server shutdown',async()=>{
 const f=fixture();assert.ok(await installUsdWalletConnection({...f,connectionString:url}));
 assert.equal(f.state.options.ssl.rejectUnauthorized,true);
 assert.equal(new URL(f.state.options.connectionString).search,'');
 f.server.emit('close');assert.equal(f.state.closed,1);
});
test('rejects every failed permission check',async()=>{
 for(const key of ['identity_ok','schema_ok','schema_safe','tables_ok','role_safe']){
 const f=fixture({[key]:false});assert.equal(await installUsdWalletConnection({...f,connectionString:url}),null);assert.equal(f.state.closed,1);
 }
});
test('database error fails closed without propagating credentials',async()=>{
 const f=fixture({},true);assert.equal(await installUsdWalletConnection({...f,connectionString:url}),null);assert.equal(f.state.closed,1);
});
