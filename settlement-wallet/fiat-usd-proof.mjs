import { webcrypto } from 'node:crypto';

const { subtle } = webcrypto;

export async function verifyWalletSignature({
    publicKey,
    challenge,
    signature
}) {
    try {
        if (publicKey?.kty !== 'EC' ||
            publicKey?.crv !== 'P-256' ||
            typeof challenge !== 'string' ||
            !challenge ||
            typeof signature !== 'string') {
            return false;
        }

        const key = await subtle.importKey(
            'jwk',
            publicKey,
            { name: 'ECDSA', namedCurve: 'P-256' },
            false,
            ['verify']
        );

        return await subtle.verify(
            { name: 'ECDSA', hash: 'SHA-256' },
            key,
            Buffer.from(signature, 'base64url'),
            new TextEncoder().encode(challenge)
        );
    } catch {
        return false;
    }
}
