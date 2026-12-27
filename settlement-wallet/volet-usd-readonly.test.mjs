import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createVoletUsdReader } from './volet-usd-readonly.mjs';
const walletId='USD123456789012';
const make=fetchImpl=>createVoletUsdReader({apiName:'test',accountEmail:'test@example.com',
    apiPassword:'fake-test-password',walletId,fetchImpl,now:()=>new Date('2026-12-27T19:00:00Z')});
test('fixed read-only HTTPS endpoint, UTC hash, correct wallet, no financial activation', async()=>{
    const reader=make(async(url,opts)=>{
        assert.equal(url,'https://api.volet.com/api/account/balances');
        assert.equal(opts.method,'GET'); assert.equal(opts.redirect,'error');
        assert.equal(opts.headers['Authentication-Token'],createHash('sha256').update('fake-test-password:20261227:19').digest('hex'));
        return {status:200,json:async()=>[{walletId,currency:'USD',amount:0},{walletId:'EUR123456789012',currency:'EUR',amount:10}]};
    });
    const row=await reader.readBalance();
    assert.equal(row.amount,'0.00'); assert.equal(row.providerVerified,false); assert.equal(row.contributesToBalance,false);
});
test('rejects unauthorized, other wallets, unexpected amounts and currency',async()=>{
    for (const [status,data] of [[401,[]],[200,[{walletId:'USD999999999999',currency:'USD',amount:10}]],
        [200,[{walletId,currency:'USDT',amount:10}]],[200,[{walletId,currency:'USD',amount:1.001}]]]) {
        await assert.rejects(make(async()=>({status,json:async()=>data})).readBalance());
    }
});
