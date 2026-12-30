import { createHash } from "node:crypto";
import { createBitcoinProofChallenges } from "../settlement-wallet/bitcoin-proof-challenges.mjs";

export function createWallet2026BitcoinProof({ configuredAddress, db }) {
    const service = createBitcoinProofChallenges({
        configuredAddress,
        scope: "wallet2026"
    });

    function sessionKey(subject, session) {
        for (const value of [subject, session]) {
            if (typeof value !== "string" ||
                !value.length || value.length > 255) {
                throw Error("invalid_session");
            }
        }
        return createHash("sha256")
            .update(JSON.stringify([subject, session]))
            .digest("hex");
    }

    return Object.freeze({
        async status(subject) {
            sessionKey(subject, "status");

            const { rows } = await db.query(
                `SELECT verified_at
                 FROM wallet_ownership.bitcoin_confirmations
                 WHERE subject = $1 AND address = $2`,
                [subject, configuredAddress]
            );

            const verifiedAt = rows[0]?.verified_at ?? null;

            return {
                address: configuredAddress,
                verified: verifiedAt !== null,
                persisted: verifiedAt !== null,
                verifiedAt,
                financialActivation: false
            };
        },
        issue(subject, session, address) {
            return service.issue(sessionKey(subject, session), address);
        },

        async verify(subject, session, address, signature) {
            let proof;

            const verified = service.verify(
                sessionKey(subject, session),
                address,
                signature,
                result => { proof = result; }
            );

            if (!verified || !proof) {
                return {
                    verified: false,
                    persisted: false,
                    financialActivation: false
                };
            }

            const result = await db.query(
                `INSERT INTO wallet_ownership.bitcoin_confirmations
                 (subject, address, challenge_digest)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (subject)
                 DO UPDATE SET
                    verified_at = clock_timestamp(),
                    challenge_digest = EXCLUDED.challenge_digest
                 WHERE bitcoin_confirmations.address = EXCLUDED.address
                 RETURNING address`,
                [subject, proof.address, proof.challengeDigest]
            );

            if (result.rowCount !== 1) throw Error("registry_conflict");

            return {
                verified: true,
                persisted: true,
                financialActivation: false
            };
        }
    });
}
