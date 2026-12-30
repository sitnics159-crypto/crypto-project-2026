import test from "node:test";
import assert from "node:assert/strict";
import {createWallet2026BtcPayment, createWallet2026BtcConnector} from "./btc2026-payment-ui.mjs";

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

const scope = "bip122:000000000019d6689c085ae165831e93";
function sdkFixture() {
  let authorized = true, calls = 0;
  const client = {getSession: async () => ({sessionScopes: {[scope]: {accounts: authorized ? [scope+":"+owner] : []}}}),
    invokeMethod: async () => {throw Error("must_not_send");}};
  const wallet = {client, features: {"bitcoin:connect": {connect: async () => {
    calls++; throw Object.assign(Error("pending"), {code:-32002});
  }}}};
  return {wallet, calls:()=>calls, authorize:value=>{authorized=value;}};
}
test("Wallet2026 restores the official SDK session without invoking connect or native discovery", async () => {
  const f = sdkFixture();
  const connector = createWallet2026BtcConnector({openSdk:async()=>({wallet:f.wallet}),
    discoverNative:async()=>{throw Error("native must not be used");}});
  const rail = await connector.connect(owner);
  await rail.verify();
  assert.equal(f.calls(),0);
  assert.equal(connector.pending,false);
});
test("Wallet2026 recovers pending authorization by re-reading the SDK session", async () => {
  const f = sdkFixture(); f.authorize(false);
  let polls=0;
  const connector = createWallet2026BtcConnector({openSdk:async()=>({wallet:f.wallet}), discoverNative:async()=>null,
    wait: async (wallet,address,client) => {
      polls++;
      if (polls===1) return null;
      f.authorize(true);
      assert.equal(wallet,f.wallet); assert.equal(address,owner);
      const {restoreBtcPaymentRail} = await import("../settlement-wallet/personal-btc-transfer.mjs");
      return restoreBtcPaymentRail(wallet,address,client);
    }});
  await assert.rejects(connector.connect(owner),/pending/);
  assert.equal(connector.pending,true);
  await (await connector.connect(owner)).verify();
  assert.equal(f.calls(),1);
  assert.equal(connector.pending,false);
});
test("Wallet2026 falls back to native only when official SDK is unavailable", async () => {
  const f = sdkFixture();
  let discoveries=0;
  const connector = createWallet2026BtcConnector({openSdk:async()=>{throw Error("unavailable");},
    discoverNative:async()=>{discoveries++;return f.wallet;}});
  await (await connector.connect(owner)).verify();
  assert.equal(discoveries,1);
  assert.equal(f.calls(),0);
});

test("Wallet2026 pending retries never create another authorization request", async () => {
  const f = sdkFixture(); f.authorize(false);
  const connector = createWallet2026BtcConnector({
    openSdk: async () => ({wallet:f.wallet, client:f.wallet.client}),
    discoverNative: async () => null,
    wait: async () => null
  });
  for (let i=0;i<4;i++) {
    await assert.rejects(connector.connect(owner), {code:-32002});
    assert.equal(connector.pending,true);
    assert.equal(f.calls(),1);
  }
});

test("Wallet2026 permits a new explicit connect only after provider rejection", async () => {
  const f = sdkFixture(); f.authorize(false);
  let polls = 0;
  const connector = createWallet2026BtcConnector({
    openSdk: async () => ({wallet:f.wallet}),
    discoverNative: async () => null,
    wait: async () => {
      if (++polls === 2) throw Object.assign(Error("rejected"), {code:4001});
      return null;
    }
  });
  await assert.rejects(connector.connect(owner), {code:-32002});
  await assert.rejects(connector.connect(owner), {code:4001});
  assert.equal(connector.pending,false);
  assert.equal(f.calls(),1);
  await assert.rejects(connector.connect(owner), {code:-32002});
  assert.equal(f.calls(),2);
});
