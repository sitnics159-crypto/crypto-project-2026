import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNeonAccount } from './neon-account.mjs';
import { createFiatOwnerService } from '../settlement-wallet/fiat-usd-neon-store.mjs';
import { renderPersonalWalletPage } from '../settlement-wallet/page.mjs';
import {
    createOwnerKeyPair,
    exportOwnerPublicKey,
    signFiatChallenge
} from '../settlement-wallet/fiat-usd-browser-proof.mjs';

const origin = 'https://wallet.example';
const base = '/api/account/wallet/fiat-owner/';

const registry = new Map();
const consumed = new Set();

const service = createFiatOwnerService({
    withTransaction: work => work({
        async query(sql, params) {
            if (sql.includes('SELECT public_key')) {
                const key = registry.get(params[0]);
                return {rows: key ? [{public_key:key}] : []};
            }
            if (sql.includes('INSERT INTO personal_wallet.fiat_usd_owner_keys')) {
                assert.equal(registry.has(params[0]), false);
                registry.set(params[0], JSON.parse(params[1]));
                return {rows:[]};
            }
            if (sql.includes('INSERT INTO personal_wallet.fiat_usd_consumed_challenges')) {
                assert.equal(consumed.has(params[0]), false);
                consumed.add(params[0]);
                return {rows:[]};
            }
            if (sql.includes('UPDATE personal_wallet.fiat_usd_owner_keys')) {
                return {rows:[]};
            }
            throw Error('Unexpected SQL');
        }
    })
});

function account(enabled) {
    return createNeonAccount({
        origin,
        assets: new Map(),
        identityOnly: true,
        googleEnabled: true,
        financeOwnerEmail: 'owner@example.com',
        personalFiatOwnerService: enabled ? service : null,

        async proxy(request) {
            const cookie = request.headers.get('cookie');

            if (!cookie) {
                return Response.json(null, {status:401});
            }

            const owner = cookie.startsWith('owner');

            const user = {
                id: owner ? 'owner-id' : 'foreign-id',
                email: owner ? 'owner@example.com' : 'foreign@example.com',
                emailVerified: true
            };

            return Response.json({
                user,
                session: {id:cookie, userId:user.id}
            });
        }
    });
}

const active = account(true);
const disabled = account(false);

function post(handler, route, body, cookie = 'owner-a', source = origin) {
    return handler(new Request(origin + base + route, {
        method:'POST',
        headers:{
            origin: source,
            cookie,
            'content-type':'application/json'
        },
        body:JSON.stringify(body)
    }));
}

test('Disabled service rejects requests', async () => {
    assert.equal((await post(disabled,'challenge',{mode:'enroll'})).status,404);
});

test('Unauthenticated requests rejected', async () => {
    assert.equal((await post(active,'challenge',{mode:'enroll'},'')).status,401);
});

test('Foreign account rejected', async () => {
    assert.equal((await post(active,'challenge',{mode:'enroll'},'foreign')).status,403);
});

test('Cross-origin request rejected', async () => {
    assert.equal((await post(active,'challenge',{mode:'enroll'},'owner-a','https://foreign.example')).status,403);
});

test('Signed challenge, session binding and replay protection', async () => {
    const keys = await createOwnerKeyPair();
    const publicKey = await exportOwnerPublicKey(keys);

    const response = await post(active,'challenge',{mode:'enroll'});
    assert.equal(response.status,200);

    const {challenge} = await response.json();
    const signature = await signFiatChallenge(keys.privateKey,challenge);

    const body = {mode:'enroll',challenge,signature,publicKey};

    assert.equal((await post(active,'verify',body,'owner-b')).status,403);

    const verified = await post(active,'verify',body);
    assert.equal(verified.status,200);

    const result = await verified.json();
    assert.equal(result.ownerSignatureVerified,true);
    assert.equal(result.providerVerified,false);
    assert.equal(result.contributesToBalance,false);
    assert.equal(result.financialActivation,false);

    assert.equal((await post(active,'verify',body)).status,403);
});

test('USD signature buttons respect service configuration', () => {
    const off = renderPersonalWalletPage(null,false,'',[],null,{hideTon:true});
    const on = renderPersonalWalletPage(null,false,'',[],null,{
        hideTon:true,fiatOwnerProofEnabled:true
    });

    assert.doesNotMatch(off,/id="fiat-owner-enroll"/);
    assert.match(on,/id="fiat-owner-enroll"/);
    assert.match(on,/id="fiat-owner-verify"/);
});
