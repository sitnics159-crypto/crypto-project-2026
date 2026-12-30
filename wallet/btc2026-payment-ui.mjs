import {parseBtcAmount, validateBtcAddress, discoverBtcPaymentWallet, waitBtcPaymentWallet, supportsBtcPayment, connectBtcPaymentRail, btcPaymentConnectError, isPendingBtcConnection, restoreBtcPaymentRail, waitBtcPaymentApproval} from "../settlement-wallet/personal-btc-transfer.mjs";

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

// Prefer the same official transport used by BTC Proof. Pending recovery
// first checks the existing session; only explicit retries may request access.
export function createWallet2026BtcConnector({openSdk, discoverNative,
  restore = restoreBtcPaymentRail, connect = connectBtcPaymentRail,
  wait = waitBtcPaymentApproval}) {
  let sdk = null, pending = null;
  return {
    get pending() { return pending !== null; },
    async connect(owner) {
      if (pending) {
        let rail;
        try {
          rail = await wait(pending.wallet, owner, pending.client, {timeoutMs: 7000, intervalMs: 700});
        } catch (error) {
          // Only an explicit provider rejection clears pending; a timeout does not.
          if ([error?.code, error?.rpcCode, error?.cause?.code, error?.data?.originalError?.code].some(code => Number(code) === 4001)) pending = null;
          throw error;
        }
        if (rail) { pending = null; return rail; }
        throw Object.assign(Error("pending"), {code: -32002});
      }
      if (!sdk) {
        try { sdk = await openSdk(); } catch { sdk = null; }
      }
      const wallet = sdk?.wallet || await discoverNative();
      if (!wallet || !(supportsBtcPayment(wallet) || (typeof sdk?.client?.getSession === "function" && typeof sdk?.client?.invokeMethod === "function"))) throw Error("provider");
      const client = sdk?.client || wallet.client || null;
      try {
        const existing = await restore(wallet, owner, client);
        if (existing) return existing;
        return await connect(wallet, owner, client);
      } catch (error) {
        if (!isPendingBtcConnection(error)) throw error;
        pending = {wallet, client};
        const rail = await wait(wallet, owner, client, {timeoutMs: 7000, intervalMs: 700});
        if (rail) { pending = null; return rail; }
        throw error;
      }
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
  let busy = false, enabled = false, registryReady = false, connected = false, prepared = false;
  let discovery = null; try { discovery = discoverBtcPaymentWallet(window); } catch {}
  const connector = createWallet2026BtcConnector({
    openSdk: async () => {
      const {openMetaMaskBitcoin} = await import("./metamask-btc-bundle.mjs");
      return openMetaMaskBitcoin({signal: AbortSignal.timeout(15000)});
    },
    discoverNative: () => waitBtcPaymentWallet(discovery)
  });
  const payment = createWallet2026BtcPayment({
    readProof: async () => {
      const res = await fetch("/api/account/wallet/btc-proof/status", {credentials:"same-origin", cache:"no-store", signal:AbortSignal.timeout(12000)});
      if (!res.ok) throw Error("registry_unavailable");
      return res.json();
    },
    connectRail: owner => connector.connect(owner)
  });
  const update = () => {
    copy.disabled = !registryReady || !receive.value;
    connect.disabled = busy || (registryReady && !enabled); connect.textContent = !registryReady ? "Повторить проверку BTC-реестра" : connector.pending ? "Проверить BTC-сессию MetaMask" : "Подключить MetaMask для переводов BTC";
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
  copy.addEventListener("click", async () => {
    if (!registryReady || !receive.value) return;
    const address = receive.value;
    try {
      await navigator.clipboard.writeText(address);
      status.textContent = "Адрес Bitcoin Mainnet скопирован.";
    } catch {
      receive.focus(); receive.select();
      status.textContent = "Адрес выделен. Скопируйте его вручную (Ctrl+C).";
    }
  });
  connect.addEventListener("click", () => !registryReady ? refresh() : run(async () => {
    clear(); connected = false; txLink.hidden = true;
    status.textContent = "Проверяем действующую BTC-сессию MetaMask…";
    await payment.connect(); connected = true;
    status.textContent = "Подключён подтверждённый BTC-адрес. Подготовьте перевод.";
  }, error => { connected = false; status.textContent = isPendingBtcConnection(error) ? "MetaMask сообщает о незавершённом запросе BTC. Сессия проверена, но доступ не выдан. Повторить проверку можно кнопкой выше." : btcPaymentConnectError(error, "проверка Bitcoin Mainnet"); }));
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
