import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { createKrakenUsdReader } from './kraken-usd-readonly.mjs';

const apiSecret = Buffer.from('fake-test-secret').toString('base64');
const now = () => 1700000000000;
const make = fetchImpl => createKrakenUsdReader({apiKey:'test-key',apiSecret,fetchImpl,now});
const ok = result => ({status:200,json:async()=>({error:[],result})});
test('only two documented read endpoints, signed body, strict key permissions, literal fiat USD', async()=>{
    const seen=[];
    const reader=make(async(url,opts)=>{
        const path=new URL(url).pathname;
        const nonce=JSON.parse(opts.body).nonce;
        seen.push([path,nonce]);
        assert.equal(new URL(url).origin,'https://api.kraken.com');
        assert.equal(opts.method,'POST'); assert.equal(opts.redirect,'error');
        const digest=createHash('sha256').update(String(nonce)+opts.body).digest();
        if (path.endsWith('GetApiKeyInfo')) assert.equal(opts.headers['API-Sign'],'NNcZrxxNq/8sDUEw+dY5nW0Cu9XtN3nizBl8BqKa2r2zuEtVfcn7ea02xd61GBhDMFJ8bBM9125vu8qLY2ZaOA==');
        assert.equal(opts.headers['API-Sign'],createHmac('sha512',Buffer.from(apiSecret,'base64')).update(path).update(digest).digest('base64'));
        return path.endsWith('GetApiKeyInfo')?ok({permissions:['query-funds']}):ok({ZUSD:'12.3400',USDC:'99999'});
    });
    const row=await reader.readBalance();
    assert.deepEqual(seen,[['/0/private/GetApiKeyInfo',1700000000000],['/0/private/Balance',1700000000001]]);
    assert.equal(row.amount,'12.3400'); assert.equal(row.currency,'USD');
    assert.equal(row.providerVerified,false); assert.equal(row.contributesToBalance,false);
});
test('rejects missing or excess permissions without querying the balance', async()=>{
    for(const permissions of [[],['query-funds','withdraw-funds'],['query-funds','modify-trades'],undefined]){
        let calls=0;
        await assert.rejects(make(async()=>{calls++;return ok({permissions})}).readBalance(),/unavailable/);
        assert.equal(calls,1);
    }
});
test('rejects missing fiat, stablecoin-only, malformed balances and provider errors', async()=>{
    for(const result of [{USDC:'10'},{USD:'10'},{ZUSD:'-1'},{ZUSD:'1e3'},{ZUSD:10},{ZUSD:'1.12345'}]){
        let calls=0;
        await assert.rejects(make(async()=>++calls===1?ok({permissions:['query-funds']}):ok(result)).readBalance());
    }
    await assert.rejects(make(async()=>({status:401})).readBalance());
    await assert.rejects(make(async()=>({status:200,json:async()=>({error:['EAPI:Invalid signature']})})).readBalance());
});
test('preserves actual zero and monotonic nonces during concurrent reads', async()=>{
    const nonces=[];
    const reader=make(async(url,opts)=>{
        nonces.push(JSON.parse(opts.body).nonce);
        return url.endsWith('GetApiKeyInfo')?ok({permissions:['query-funds']}):ok({ZUSD:'0.0000'});
    });
    const rows=await Promise.all([reader.readBalance(),reader.readBalance()]);
    assert.deepEqual(nonces,[1700000000000,1700000000001,1700000000002,1700000000003]);
    assert.equal(rows[0].amount,'0.0000');
});
