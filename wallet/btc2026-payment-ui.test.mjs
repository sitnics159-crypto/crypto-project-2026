import test from "node:test";
import assert from "node:assert/strict";
import {createWallet2026BtcPayment} from "./btc2026-payment-ui.mjs";

const owner = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
const recipient = "3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy";

function fixture() {
  let p = {address: owner, verified: true, persisted: true, transferEnabled: false};
  const calls = [];
  let matching = true;
  const service = createWallet2026BtcPayment({
    readProof: async () => p,
    connectRail: async address => {
      calls.push(["connect", address]);
      return {
        verify: async () => { if (!matching) throw Error("account"); },
        send: async (to, amount) => {calls.push(["send", to, amount]); return "f".repeat(64);}
      };
    }
  });
  return {service, calls, set: fields => {p = {...p, ...fields};}, mismatch: () => {matching = false;}};
}

test("saved proof exposes receive address but transfer defaults to closed", async () => {
  const f = fixture();
  assert.deepEqual(await f.service.status(), {address: owner, transferEnabled:false});
  await assert.rejects(f.service.connect(), /transfer_disabled/);
  assert.deepEqual(f.calls, []);
  f.set({persisted:false});
  await assert.rejects(f.service.status(), /proof_required/);
});

test("exact BTC preparation does not send, explicit send consumes draft once", async () => {
  const f = fixture(); f.set({transferEnabled:true});
  await f.service.connect();
  const draft = await f.service.prepare(recipient,"0.00001234");
  assert.equal(draft.sats,"1234");
  assert.deepEqual(f.calls,[["connect",owner]]);
  assert.equal(await f.service.send(recipient,"0.00001234"),"f".repeat(64));
  await assert.rejects(f.service.send(recipient,"0.00001234"),/not_prepared/);
  assert.deepEqual(f.calls,[["connect",owner],["send",recipient,"0.00001234"]]);
});

test("flag removal or invalid proof blocks a previously prepared draft", async () => {
  const f = fixture(); f.set({transferEnabled:true});
  await f.service.connect(); await f.service.prepare(recipient,"1");
  f.set({transferEnabled:false});
  await assert.rejects(f.service.send(recipient,"1"),/transfer_disabled/);
  assert.deepEqual(f.calls,[["connect",owner]]);
  f.set({transferEnabled:true}); await f.service.prepare(recipient,"1");
  f.set({verified:false});
  await assert.rejects(f.service.send(recipient,"1"),/proof_required/);
  assert.deepEqual(f.calls,[["connect",owner]]);
});

test("changed recipient/amount, account mismatch and self-transfer cannot send", async () => {
  const f = fixture(); f.set({transferEnabled:true});
  await f.service.connect();
  await assert.rejects(f.service.prepare(owner,"1"),/self/);
  await assert.rejects(f.service.prepare(recipient,"0.000000001"),/amount/);
  await f.service.prepare(recipient,"1");
  await assert.rejects(f.service.send(recipient,"2"),/changed/);
  await f.service.prepare(recipient,"1");
  f.mismatch();
  await assert.rejects(f.service.send(recipient,"1"),/account/);
  assert.deepEqual(f.calls,[["connect",owner]]);
});
