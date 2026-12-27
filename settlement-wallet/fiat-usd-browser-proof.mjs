export async function createOwnerKeyPair() {
    return crypto.subtle.generateKey(
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['sign', 'verify']
    );
}

export async function exportOwnerPublicKey(keys) {
    return crypto.subtle.exportKey(
        'jwk',
        keys.publicKey
    );
}

export async function signFiatChallenge(privateKey, challenge) {
    if (typeof challenge !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(challenge)) {
        throw new Error('Invalid challenge');
    }

    const signature = await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        privateKey,
        new TextEncoder().encode(challenge)
    );

    return btoa(
        String.fromCharCode(...new Uint8Array(signature))
    ).replace(/\+/g, '-')
     .replace(/\//g, '_')
     .replace(/=+$/, '');
}
