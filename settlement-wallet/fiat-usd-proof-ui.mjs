import {
    registerOrLoadOwnerKeys, loadOwnerKeys
} from './fiat-usd-key-storage.mjs';

import {
    exportOwnerPublicKey,
    signFiatChallenge
} from './fiat-usd-browser-proof.mjs';

const base = '/api/account/wallet/fiat-owner/';

const register = document.getElementById('fiat-owner-enroll');
const verify = document.getElementById('fiat-owner-verify');
const status = document.getElementById('fiat-owner-status');

async function post(route, payload) {
    const response = await fetch(base + route, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        throw new Error('HTTP ' + response.status);
    }

    return response.json();
}

async function confirm(mode) {
    register.disabled = true;
    verify.disabled = true;

    try {
        status.textContent = 'Подготовка цифровой подписи…';

        const issued = await post('challenge', {mode});

        const keys = mode === 'enroll'
            ? await registerOrLoadOwnerKeys(issued.ownerId)
            : await loadOwnerKeys(issued.ownerId);

        if (!keys) {
            throw new Error('Registered browser key missing');
        }

        const signature = await signFiatChallenge(
            keys.privateKey, issued.challenge
        );

        const payload = {
            mode,
            challenge: issued.challenge,
            signature
        };

        if (mode === 'enroll') {
            payload.publicKey = await exportOwnerPublicKey(keys);
        }

        const result = await post('verify', payload);

        if (result.ownerSignatureVerified !== true) {
            throw new Error('Signature rejected');
        }

        status.textContent =
            'Подпись владельца подтверждена. ' +
            'Финансовый аккаунт USD не подтверждён.';
    } catch (error) {
        status.textContent =
            'Подпись не подтверждена: ' + error.message;
    } finally {
        register.disabled = false;
        verify.disabled = false;
    }
}

if (register && verify && status) {
    register.addEventListener('click', () => confirm('enroll'));
    verify.addEventListener('click', () => confirm('verify'));
}
