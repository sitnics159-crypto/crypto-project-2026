import { openMetaMaskBitcoin } from "./metamask-btc-bundle.mjs";

const api = "/api/account/wallet/btc-proof/";
const button = document.getElementById("btc2026-sign");
const status = document.getElementById("btc2026-status");
const addressLabel = document.getElementById("btc2026-address");
let address = null;

async function request(path, body, signal) {
    const response = await fetch(api + path, {
        ...(body ? {
            method: "POST",
            headers: {"content-type": "application/json"},
            body: JSON.stringify(body)
        } : {}),
        credentials: "same-origin",
        cache: "no-store",
        signal
    });

    if (!response.ok) throw Error("request_failed");
    return response.json();
}

async function refresh() {
    button.disabled = true;
    try {
        const result = await request("status");
        address = result.address;
        addressLabel.textContent = address;

        if (result.verified === true && result.persisted === true) {
            status.textContent = "Владение BTC подтверждено. Подпись сохранена.";
            button.textContent = "BTC Proof подтверждён";
        } else {
            status.textContent = "Подтвердите владение BTC через MetaMask.";
            button.textContent = "Подтвердить BTC через MetaMask";
            button.disabled = false;
        }
    } catch {
        status.textContent = "Реестр BTC временно недоступен.";
    }
}

button?.addEventListener("click", async () => {
    button.disabled = true;
    const controller = new AbortController();
    const signal = controller.signal;
    const timer = setTimeout(() => controller.abort(), 120000);
    let sdk;

    try {
        status.textContent = "Подключение MetaMask Bitcoin…";

        sdk = await openMetaMaskBitcoin({signal});
        if (!sdk) throw Error("metamask_unavailable");

        const wallet = sdk.wallet;
        const connect = wallet.features["bitcoin:connect"];
        const sign = wallet.features["bitcoin:signMessage"];

        if (!wallet.chains?.includes("bitcoin:mainnet") ||
            !connect || !sign) throw Error("unsupported");

        const result = await connect.connect({purposes: ["payment"]});
        signal.throwIfAborted();

        const account = result.accounts?.find(a =>
            a.address === address &&
            (!a.chains || a.chains.includes("bitcoin:mainnet"))
        );

        if (!account) throw Error("address_mismatch");

        const challenge = await request("challenge", {address}, signal);

        if (challenge.address !== address ||
            !challenge.message?.startsWith("Crypto Wallet 2026 ownership proof ONLY\n") ||
            challenge.expiresAt <= Date.now()) {
            throw Error("invalid_challenge");
        }

        status.textContent = "Подтвердите только подпись сообщения BIP-322.";

        const signed = await sign.signMessage({
            account,
            message: new TextEncoder().encode(challenge.message)
        });

        signal.throwIfAborted();

        if (Array.isArray(signed) && signed.length !== 1) {
            throw Error("invalid_signature");
        }

        const data = Array.isArray(signed) ? signed[0] : signed;

        if (data.address && data.address !== address) {
            throw Error("address_mismatch");
        }

        const signature = typeof data.signature === "string"
            ? data.signature
            : btoa(String.fromCharCode(...data.signature));

        const proof = await request("verify", {address, signature}, signal);

        if (proof.verified !== true || proof.persisted !== true ||
            proof.financialActivation !== false) {
            throw Error("proof_rejected");
        }

        await refresh();
    } catch (error) {
        status.textContent = error.message === "address_mismatch"
            ? "Выбран другой BTC-адрес MetaMask."
            : "BTC Proof не подтверждён. Попробуйте снова.";
        button.disabled = false;
    } finally {
        clearTimeout(timer);
        if (sdk) await sdk.close().catch(() => {});
    }
});

if (button && status && addressLabel) refresh();
