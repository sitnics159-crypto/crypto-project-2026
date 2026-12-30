import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { beginCell, storeStateInit } from '@ton/core';
import { WalletContractV4, WalletContractV5R1 } from '@ton/ton';
import { readInitialTonWalletKey } from './ton-state-init.mjs';
import { DOMAIN, proofDigest, verifyOwnerProof } from './ton-owner-proof.mjs';

const keys = generateKeyPairSync('ed25519');
const publicKey = keys.publicKey.export({
    type: 'spki', format: 'der'
}).subarray(-32);

for (const [version, wallet] of [
    ['V4', WalletContractV4.create({workchain: 0, publicKey})],
    ['V5', WalletContractV5R1.create({publicKey})]
]) {
    const address = wallet.address.toRawString();

    const walletStateInit = beginCell()
        .store(storeStateInit(wallet.init))
        .endCell().toBoc().toString('base64');

    const input = {address, network: '-239', walletStateInit};

    test(`${version}: correct address and public key`, () => {
        assert.deepEqual(readInitialTonWalletKey(input), publicKey);
    });

    test(`${version}: rejects another address and network`, () => {
        assert.throws(() => readInitialTonWalletKey({
            ...input, address: '0:' + 'a'.repeat(64)
        }));
        assert.throws(() => readInitialTonWalletKey({
            ...input, network: '-3'
        }));
    });

    test(`${version}: verifies Ed25519 and rejects replay`, async () => {
        const now = 1800000000;
        const payload = 'a'.repeat(64);
        const sessionId = 'test-session';

        const proof = {
            domain: {value: DOMAIN, lengthBytes: Buffer.byteLength(DOMAIN)},
            timestamp: now,
            payload
        };

        proof.signature = sign(
            null,
            proofDigest(address, proof, {allowCandidate: true}),
            keys.privateKey
        ).toString('base64');

        let used = false;

        const options = {
            sessionId,
            now,
            challenge: {sessionId, issuedAt: now, payload},
            allowCandidate: true,
            resolveTrustedKey: async () => readInitialTonWalletKey(input),
            consumeChallenge: async () => {
                if (used) return false;
                used = true;
                return true;
            }
        };

        const request = {address, network: '-239', proof};

        assert.equal(await verifyOwnerProof(request, options), true);
        assert.equal(await verifyOwnerProof(request, options), false);
    });
}
