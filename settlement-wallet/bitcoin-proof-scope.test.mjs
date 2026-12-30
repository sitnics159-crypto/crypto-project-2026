import test from "node:test";
import assert from "node:assert/strict";
import { createBitcoinProofChallenges } from "./bitcoin-proof-challenges.mjs";
import { address, witness } from "./keeper-btc-test-fixture.mjs";

test("Wallet2026 BTC proof", () => {
    const service = createBitcoinProofChallenges({
        configuredAddress: address,
        scope: "wallet2026"
    });

    const challenge = service.issue("owner", address);
    assert.match(challenge.message, /crypto-project-2026\.onrender\.com/);

    const signature = witness(challenge.message).toString("base64");
    assert.equal(service.verify("owner", address, signature), true);
    assert.equal(service.verify("owner", address, signature), false);
});

test("Wallet2027 origin preserved", () => {
    const service = createBitcoinProofChallenges({
        configuredAddress: address
    });

    const challenge = service.issue("owner", address);
    assert.match(challenge.message, /cryptos-wallet2027\.onrender\.com/);
});
