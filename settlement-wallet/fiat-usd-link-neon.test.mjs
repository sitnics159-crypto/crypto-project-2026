import test from 'node:test';
import assert from 'node:assert/strict';
import { createUsdLinkNeonService } from './fiat-usd-link-neon.mjs';
import { createOwnerKeyPair, exportOwnerPublicKey, signFiatChallenge } from './fiat-usd-browser-proof.mjs';

test('consent persists, restores in a fresh service, stays owner/connection bound and never activates funds', async () => {
    const keys = await createOwnerKeyPair();
    const key = await exportOwnerPublicKey(keys);
    const rows = [];
    let fail = false;
    const withTransaction = work => work({query: async (sql, args) => {
        if (sql.startsWith('INSERT')) {
            if (fail) throw Error('test database unavailable');
            const [owner, connection, challenge, signature, verifiedKey] = args;
            assert.deepEqual(JSON.parse(verifiedKey), key);
            if (owner !== 'owner') return {rows:[]};
            rows.push({owner,connection,challenge,signature,public_key:key});
            return {rows:[{challenge}]};
        }
        if (sql.includes('JOIN personal_wallet')) {
            return {rows:rows.filter(r=>r.owner===args[0] && r.connection===args[1]).slice(-1)};
        }
        return {rows:args[0]==='owner'?[{public_key:key}]:[]};
    }});
    const make = (connectionId='pending', persistenceEnabled=true) =>
        createUsdLinkNeonService({withTransaction,connectionId,persistenceEnabled});
    const service = make();
    const ctx = {ownerId:'owner',sessionId:'session'};
    assert.equal(await service.restore(ctx),'awaiting');
    const {challenge} = service.issue(ctx);
    const input = {...ctx,challenge,signature:await signFiatChallenge(keys.privateKey,challenge)};
    assert.equal(await service.confirm({...input,sessionId:'foreign'}),null);
    const result = await service.confirm(input);
    assert.equal(result.persisted,true);
    assert.equal(result.providerVerified,false);
    assert.equal(result.financialActivation,false);
    assert.equal(await service.confirm(input),null);
    assert.equal(await make().restore(ctx),'saved');
    assert.equal(await make('other').restore(ctx),'awaiting');
    assert.equal(await make().restore({ownerId:'foreign'}),'awaiting');
    assert.equal(await make('pending',false).restore(ctx),'not_configured');
    const next=service.issue(ctx);
    const signed={...ctx,challenge:next.challenge,signature:await signFiatChallenge(keys.privateKey,next.challenge)};
    fail=true;
    await assert.rejects(service.confirm(signed));
    assert.equal(rows.length,1);
    rows[0].signature='A'.repeat(86);
    assert.equal(await make().restore(ctx),'unavailable');
});
