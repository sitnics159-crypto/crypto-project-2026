import test from "node:test";
import assert from "node:assert/strict";
import { createNeonAccount } from "./neon-account.mjs";
import { createWallet2026BitcoinProof } from "./wallet2026-btc-proof.mjs";
import { address, witness } from "../settlement-wallet/keeper-btc-test-fixture.mjs";

test("Wallet2026 BTC API is owner-only and persists valid proof", async () => {
    const origin = "https://crypto-project-2026.onrender.com";
    let owner = true;
    let saved = false;

    const service = createWallet2026BitcoinProof({
        configuredAddress: address,
        db: {
            query: async sql => {
                if (sql.includes("SELECT")) {
                    return {rows: saved ? [{verified_at: new Date()}] : []};
                }
                saved = true;
                return {rowCount: 1};
            }
        }
    });

    const handler = createNeonAccount({
        origin,
        googleEnabled: true,
        financeOwnerEmail: "owner@example.com",
        assets: new Map(),
        wallet2026BitcoinProof: service,
        proxy: async () => Response.json({
            user: {
                id: "subject",
                emailVerified: true,
                email: owner ? "owner@example.com" : "other@example.com"
            },
            session: {id: "session", userId: "subject"}
        })
    });

    const call = (path, body) => handler(new Request(
        origin + "/api/account/wallet/btc-proof/" + path,
        body ? {
            method: "POST",
            headers: {origin, "content-type": "application/json"},
            body: JSON.stringify(body)
        } : {}
    ));

    owner = false;
    assert.equal((await call("status")).status, 403);

    owner = true;
    const initial = await call("status");
    assert.equal(initial.status, 200);
    const initialStatus = await initial.json();
    assert.equal(initialStatus.verified, false);
    assert.equal(initialStatus.transferEnabled, false);

    const challengeResponse = await call("challenge", {address});
    assert.equal(challengeResponse.status, 200);
    const challenge = await challengeResponse.json();

    const signature = witness(challenge.message).toString("base64");

    const verified = await call("verify", {address, signature});
    assert.equal(verified.status, 200);
    assert.equal((await verified.json()).persisted, true);

    const savedStatus = await call("status").then(r => r.json());
    assert.equal(savedStatus.verified, true);
    assert.equal(savedStatus.transferEnabled, false);
    assert.equal((await call("verify", {address, signature})).status, 403);
});
