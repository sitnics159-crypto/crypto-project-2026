import { selectPersonalEthProvider } from './personal-proof-ui.mjs';
import { sendPersonalEth } from './personal-eth-transfer.mjs';

export function installEthTransferUI() {
  const owner = document.getElementById('personal-proof-address-ETH');
  const proof = document.getElementById('personal-proof-status-ETH');

  if (!owner || !proof) return;
  if (document.getElementById('personal-eth-send')) return;

  const panel = document.createElement('section');

  panel.innerHTML = `
    <h3>ETH — Ethereum Mainnet</h3>
    <label for="eth-recipient">Recipient address</label>
    <input id="eth-recipient" type="text"
      autocomplete="off" spellcheck="false">
    <label for="eth-send-amount">Amount ETH</label>
    <input id="eth-send-amount" type="text"
      inputmode="decimal" autocomplete="off">
    <button id="personal-eth-send" type="button">
      Send ETH
    </button>
    <p id="eth-send-status" role="status"></p>
  `;

  proof.after(panel);

  const button = panel.querySelector('#personal-eth-send');
  const status = panel.querySelector('#eth-send-status');

  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    let submissionAttempted = false;

    try {
      if (proof.dataset.proofPersisted !== 'true')
        throw Error('ownership_not_verified');

      const provider = selectPersonalEthProvider(window);

      if (!provider || typeof provider.request !== 'function')
        throw Error('trust_wallet_required');

      const from = owner.value.trim();
      const to = panel.querySelector('#eth-recipient').value.trim();
      const amount = panel.querySelector('#eth-send-amount').value.trim();

      await provider.request({method:'eth_requestAccounts'});

      const guardedProvider = {
        async request(args) {
          if (args.method === 'eth_sendTransaction') {
            submissionAttempted = true;
          }
          return provider.request(args);
        }
      };
      const result = await sendPersonalEth({
        provider: guardedProvider, from, to, amount,
        confirm: async details => window.confirm(
          'Ethereum Mainnet\n' +
          'From: ' + details.from + '\n' +
          'To: ' + details.to + '\n' +
          'Amount: ' + details.amount + ' ETH\n' +
          'Estimated fee: ' + details.estimatedFeeWei + ' wei\n' +
          'Confirm final transaction in Trust Wallet.'
        )
      });

      status.textContent = 'Submitted, not confirmed: ' + result.hash;
    } catch (error) {
      status.textContent =
        error?.code === 4001 || error?.message === 'cancelled'
          ? 'Transaction cancelled.'
          : 'Transaction not verified. Check Trust Wallet before retrying.';
    } finally {
      button.disabled = submissionAttempted;
    }
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installEthTransferUI);
  } else {
    installEthTransferUI();
  }
}