import test from "node:test";
import assert from "node:assert/strict";
import { createWallet2026BitcoinProof } from "./wallet2026-btc-proof.mjs";
import { address, witness } from "../settlement-wallet/keeper-btc-test-fixture.mjs";

test("Wallet2026 persists only a valid Bitcoin proof", async () => {
    const writes = [];

    const service = createWallet2026BitcoinProof({
        configuredAddress: address,
        db: {
            query: async (...args) => {
                writes.push(args);
                return { rowCount: 1 };
            }
        }
    });

    const challenge = service.issue("owner", "session", address);
    const signature = witness(challenge.message).toString("base64");

    const wrong = await service.verify("other", "session", address, signature);
    assert.equal(wrong.verified, false);
    assert.equal(writes.length, 0);

    const result = await service.verify("owner", "session", address, signature);
    assert.equal(result.verified, true);
    assert.equal(result.persisted, true);
    assert.equal(result.financialActivation, false);
    assert.equal(writes.length, 1);

    const replay = await service.verify("owner", "session", address, signature);
    assert.equal(replay.verified, false);
    assert.equal(writes.length, 1);
});
