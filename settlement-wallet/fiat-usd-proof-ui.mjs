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

async function requireProofResponse(response) {
    if (response.ok) return response.json();
    const body = await response.json().catch(() => ({}));
    const messages = {
        sign_in_required: 'Войдите в аккаунт заново.',
        access_denied: 'Доступ разрешён только владельцу кошелька.',
        origin_denied: 'Откройте кошелёк непосредственно в браузере.',
        signature_rejected: 'Подпись отклонена. Используйте браузер с первоначально зарегистрированным ключом и повторите попытку.',
        fiat_owner_proof_unavailable: 'Сервис подтверждения временно недоступен.'
    };
    throw new Error(messages[body.error] || ('HTTP ' + response.status));
}

async function post(route, payload) {
    const response = await fetch(base + route, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload)
    });

    return requireProofResponse(response);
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
            throw new Error('Ключ отсутствует в этом браузере. Откройте браузер, где ключ был зарегистрирован.');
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

        register.dataset.registered = 'true';
        status.textContent =
            'Подпись владельца подтверждена. ' +
            'Финансовый аккаунт USD не подтверждён.';
    } catch (error) {
        status.textContent =
            'Подпись не подтверждена: ' + error.message;
    } finally {
        register.disabled = register.dataset.registered === 'true';
        verify.disabled = false;
    }
}

if (register && verify && status) {
    register.addEventListener('click', () => confirm('enroll'));
    verify.addEventListener('click', () => confirm('verify'));
}


const consentButton = document.getElementById('fiat-link-consent');
const consentStatus = document.getElementById('fiat-link-status');

async function linkPost(route, payload) {
    const response = await fetch(
        '/api/account/wallet/fiat-link/' + route, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify(payload)
    });
    return requireProofResponse(response);
}

if (consentButton && consentStatus) {
    consentButton.addEventListener('click', async () => {
        consentButton.disabled = true;
        try {
            const issued = await linkPost('challenge',{});
            if (!window.confirm(
                'Подключение: ' + issued.connectionId +
                '. Только чтение USD, без переводов. Подписать?'
            )) {
                consentStatus.textContent = 'Отменено.';
                return;
            }
            const keys = await loadOwnerKeys(issued.ownerId);
            if (!keys) throw Error('Ключ владельца отсутствует');

            const signature = await signFiatChallenge(
                keys.privateKey,issued.challenge
            );
            const result = await linkPost('verify',{
                challenge:issued.challenge,signature
            });

            if (result.ownerConsentVerified !== true)
                throw Error('Подпись отклонена');

            consentStatus.textContent =
                result.persisted === true
                    ? 'Согласие подписано и сохранено в Neon. Финансовый аккаунт USD не подтверждён.'
                    : 'Согласие подписано. Постоянное хранение отключено. Финансовый аккаунт USD не подтверждён.';
        } catch (error) {
            consentStatus.textContent = 'Согласие не подтверждено: ' + error.message;
        } finally {
            consentButton.disabled = false;
        }
    });
}
