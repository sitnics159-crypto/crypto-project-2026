import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {installUsdWalletConnection} from './usd-wallet-connection.mjs';
const url='postgresql://usd_wallet_app:fixture@ep-ancient-fog-bg5vp81z-pooler.c-9.eu-central-1.aws.neon.tech/neondb?sslmode=disable';
function fixture(overrides={},fail=false){
 const server=new EventEmitter();
 const state={closed:0,created:0,reports:[]};
 class Pool extends EventEmitter {
  constructor(options){super();state.created++;state.options=options;}
  async query(){if(fail)throw Error('fixture secret');return {rows:[{identity_ok:true,schema_ok:true,schema_safe:true,tables_ok:true,role_safe:true,...overrides}]};}
  async end(){state.closed++;}
 }
 return {server,state,Pool,report:value=>state.reports.push(JSON.parse(value))};
}
test('missing or invalid configuration never opens a pool',async()=>{
 const f=fixture();
 for(const connectionString of [undefined,'invalid',url.replace(':fixture',''),url.replace('usd_wallet_app','neondb_owner'),url.replace('neon.tech','example.org')])assert.equal(await installUsdWalletConnection({...f,connectionString}),null);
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

test('readiness reports use fixed codes without connection strings or exception details',async()=>{
 const cases=[
  {connectionString:undefined,status:'not_configured'},
  {connectionString:'invalid-fixture-secret',status:'blocked'},
  {connectionString:url,fail:true,status:'blocked'},
  {connectionString:url,overrides:{tables_ok:false},status:'blocked'},
  {connectionString:url,status:'ready'}
 ];
 for(const c of cases){
  const f=fixture(c.overrides,c.fail);
  const result=await installUsdWalletConnection({...f,connectionString:c.connectionString});
  assert.deepEqual(f.state.reports,[{event:'usd_wallet_connection_probe',status:c.status}]);
  assert.equal(Boolean(result),c.status==='ready');
  if(result)f.server.emit('close');
 }
});
test('diagnostic sink failure cannot change the readiness or leak a pool',async()=>{
 const f=fixture();
 assert.ok(await installUsdWalletConnection({...f,connectionString:url,report(){throw Error('sink failure');}}));
 f.server.emit('close');assert.equal(f.state.closed,1);
});
