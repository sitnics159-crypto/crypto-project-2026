import test from 'node:test';
import assert from 'node:assert/strict';
import { createNeonAccount } from './neon-account.mjs';
import { createUsdLinkNeonService } from '../settlement-wallet/fiat-usd-link-neon.mjs';
import { createOwnerKeyPair, exportOwnerPublicKey, signFiatChallenge } from '../settlement-wallet/fiat-usd-browser-proof.mjs';

const origin = 'https://wallet.example';
const keys = await createOwnerKeyPair();
const key = await exportOwnerPublicKey(keys);
const service = createUsdLinkNeonService({
    connectionId: 'test-link',
    withTransaction: work => work({
        query: async () => ({rows:[{public_key:key}]})
    })
});

const handler = enabled => createNeonAccount({
    origin, assets:new Map(), identityOnly:true,
    googleEnabled:true, financeOwnerEmail:'owner@example.com',
    personalFiatOwnerService:{},
    personalFiatLinkService:enabled ? service : null,
    proxy: async req => {
        const id = req.headers.get('cookie');
        if (!id) return Response.json(null,{status:401});
        const user = {id:'owner-id',emailVerified:true,
            email:id==='foreign'?'foreign@example.com':'owner@example.com'};
        return Response.json({user,session:{id,userId:user.id}});
    }
});

const active = handler(true);
const post = (h,route,body,cookie='owner',source=origin) =>
    h(new Request(origin+'/api/account/wallet/fiat-link/'+route,{
        method:'POST',headers:{origin:source,cookie,'content-type':'application/json'},
        body:JSON.stringify(body)
    }));

test('Disabled link', async () =>
    assert.equal((await post(handler(false),'challenge',{})).status,404));

test('Unauthenticated request', async () =>
    assert.equal((await post(active,'challenge',{},'')).status,401));

test('Foreign owner', async () =>
    assert.equal((await post(active,'challenge',{},'foreign')).status,403));

test('Cross origin', async () =>
    assert.equal((await post(active,'challenge',{},'owner','https://foreign.example')).status,403));

test('Consent, session binding, replay and no financial activation', async () => {
    const issued = await post(active,'challenge',{});
    assert.equal(issued.status,200);
    const {challenge} = await issued.json();
    const signature = await signFiatChallenge(keys.privateKey,challenge);
    const body = {challenge,signature};
    assert.equal((await post(active,'verify',body,'other-session')).status,403);
    const r = await post(active,'verify',body);
    assert.equal(r.status,200);
    const result = await r.json();
    assert.equal(result.ownerConsentVerified,true);
    assert.equal(result.providerVerified,false);
    assert.equal(result.financialActivation,false);
    assert.equal((await post(active,'verify',body)).status,403);
});
