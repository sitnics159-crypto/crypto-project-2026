import {parseBtcAmount, validateBtcAddress, discoverBtcPaymentWallet, waitBtcPaymentWallet, supportsBtcPayment, connectBtcPaymentRail, btcPaymentConnectError, isPendingBtcConnection} from "../settlement-wallet/personal-btc-transfer.mjs";

// Wallet2026 only. No server signing, no automatic send, no change to Wallet2027.
export function createWallet2026BtcPayment({readProof, connectRail}) {
  let owner = null, rail = null, draft = null;
  async function requireProof(transfer = false) {
    const p = await readProof();
    if (p?.verified !== true || p?.persisted !== true) throw Error("proof_required");
    const address = await validateBtcAddress(p.address);
    if (owner !== null && address !== owner) throw Error("address_changed");
    if (transfer && p.transferEnabled !== true) throw Error("transfer_disabled");
    owner = address;
    return {address, transferEnabled: p.transferEnabled === true};
  }
  return {
    status: () => requireProof(),
    reset() { draft = null; },
    async connect() {
      draft = null; rail = null;
      await requireProof(true);
      const connected = await connectRail(owner);
      await connected.verify();
      await requireProof(true);
      rail = connected;
    },
    async prepare(recipient, amount) {
      draft = null;
      if (!rail) throw Error("not_connected");
      await requireProof(true);
      const to = await validateBtcAddress(recipient);
      if (to === owner) throw Error("self");
      const sats = parseBtcAmount(amount);
      await rail.verify();
      draft = Object.freeze({to, amount: String(amount).trim(), sats: sats.toString()});
      return draft;
    },
    async send(recipient, amount) {
      if (!rail || !draft) throw Error("not_prepared");
      const approved = draft; draft = null; // consume once; never retry automatically
      await requireProof(true);
      if (await validateBtcAddress(recipient) !== approved.to ||
          String(amount).trim() !== approved.amount) throw Error("changed");
      await rail.verify();
      await requireProof(true);
      const txid = await rail.send(approved.to, approved.amount);
      if (!/^[a-f0-9]{64}$/i.test(txid ?? "")) throw Error("unknown_result");
      return txid;
    }
  };
}

export function mountWallet2026BtcPayment(root = document) {
  const panel = root.getElementById("btc2026-payment");
  if (!panel) return;
  const get = id => root.getElementById("btc2026-" + id);
  const receive = get("receive"), copy = get("copy"), connect = get("payment-connect"),
    recipient = get("recipient"), amount = get("amount"), prepare = get("prepare"),
    send = get("send"), status = get("payment-status"), txLink = get("tx-link");
  let busy = false, enabled = false, registryReady = false, connected = false, prepared = false, sdk = null, retryWallet = null;
  let discovery = null; try { discovery = discoverBtcPaymentWallet(window); } catch {}
  const payment = createWallet2026BtcPayment({
    readProof: async () => {
      const res = await fetch("/api/account/wallet/btc-proof/status", {credentials:"same-origin", cache:"no-store", signal:AbortSignal.timeout(12000)});
      if (!res.ok) throw Error("registry_unavailable");
      return res.json();
    },
    connectRail: async owner => {
      let wallet = retryWallet;
      if (!wallet) {
        try { await sdk?.close(); } catch {}
        sdk = null;
        wallet = await waitBtcPaymentWallet(discovery);
      }
      if (!retryWallet && (!wallet || !supportsBtcPayment(wallet))) {
        const {openMetaMaskBitcoin} = await import("./metamask-btc-bundle.mjs");
        sdk = await openMetaMaskBitcoin({signal: new AbortController().signal});
        wallet = sdk?.wallet;
      }
      if (!wallet) throw Error("provider");
      try {
        const rail = await connectBtcPaymentRail(wallet, owner, sdk?.client);
        retryWallet = null;
        return rail;
      } catch (error) {
        retryWallet = isPendingBtcConnection(error) ? wallet : null;
        throw error;
      }
    }
  });
  const update = () => {
    copy.disabled = busy || !receive.value;
    connect.disabled = busy || (registryReady && !enabled); connect.textContent = !registryReady ? "Повторить проверку BTC-реестра" : retryWallet ? "Повторить подключение MetaMask" : "Подключить MetaMask для переводов BTC";
    recipient.disabled = amount.disabled = busy || !connected;
    prepare.disabled = busy || !connected;
    send.disabled = busy || !prepared;
  };
  async function run(work, onError) {
    if (busy) return;
    busy = true; update();
    try { await work(); }
    catch (error) { onError(error); }
    finally { busy = false; update(); }
  }
  const clear = () => { payment.reset(); prepared = false; update(); };
  const refresh = () => run(async () => {
    const p = await payment.status();
    receive.value = p.address;
    enabled = p.transferEnabled; registryReady = true;
    status.textContent = enabled ? "Подключите MetaMask для переводов BTC." :
      "Адрес подтверждён. Отправка BTC пока отключена. Публичный адрес не является активированным платёжным реестром.";
  }, () => { registryReady = false; enabled = connected = false; receive.value = ""; status.textContent = "Подтверждённый BTC-адрес недоступен."; });
  copy.addEventListener("click", () => run(async () => {
    const p = await payment.status();
    if (p.address !== receive.value) throw Error("address_changed");
    await navigator.clipboard.writeText(p.address);
    status.textContent = "Адрес Bitcoin Mainnet скопирован.";
  }, () => { status.textContent = "Копирование не выполнено. Проверьте реестр."; }));
  connect.addEventListener("click", () => !registryReady ? refresh() : run(async () => {
    clear(); connected = false; txLink.hidden = true;
    status.textContent = "Подтвердите подключение BTC в MetaMask.";
    await payment.connect(); connected = true;
    status.textContent = "Подключён подтверждённый BTC-адрес. Подготовьте перевод.";
  }, error => { connected = false; status.textContent = btcPaymentConnectError(error, "проверка Bitcoin Mainnet"); }));
  for (const input of [recipient, amount]) input.addEventListener("input", clear);
  prepare.addEventListener("click", () => run(async () => {
    clear(); txLink.hidden = true;
    const p = await payment.prepare(recipient.value, amount.value);
    prepared = true;
    status.textContent = "Получатель: " + p.to + " · " + p.sats + " sat. Комиссию покажет MetaMask перед подтверждением.";
  }, () => { status.textContent = "Проверьте адрес Bitcoin Mainnet, сумму и выбранный аккаунт."; }));
  send.addEventListener("click", () => run(async () => {
    prepared = false; txLink.hidden = true;
    status.textContent = "Проверьте получателя, сумму и комиссию в MetaMask.";
    const txid = await payment.send(recipient.value, amount.value);
    status.textContent = "MetaMask вернул TXID: " + txid + ". Проверяйте подтверждения в сети Bitcoin.";
    txLink.href = "https://mempool.space/tx/" + txid; txLink.hidden = false;
  }, () => { status.textContent = "Отправка не подтверждена приложением. Проверьте историю MetaMask перед повтором."; }));
  update(); refresh();
}
if (typeof document !== "undefined") mountWallet2026BtcPayment();
