import { parseBybitBtcAddress } from './bybit-btc-preview.mjs';

const base = 'https://mempool.space/api';
function sats(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw new Error('Invalid Bitcoin amount');
  return n;
}
export async function readBitcoinAddress(address, fetcher = globalThis.fetch) {
  if (!parseBybitBtcAddress(address)) throw new Error('Invalid Bitcoin address');
  const get = async (path, json = true) => {
    const response = await fetcher(base + path, {signal: AbortSignal.timeout(5000), redirect: 'error', cache: 'no-store'});
    if (!response.ok) throw new Error('Bitcoin data unavailable');
    return json ? response.json() : response.text();
  };
  const path = '/address/' + address;
  const [info, txs, tipText] = await Promise.all([get(path), get(path + '/txs'), get('/blocks/tip/height', false)]);
  if (!/^\d+$/.test(tipText.trim()) || !Array.isArray(txs) || info.address !== address) throw new Error('Invalid Bitcoin response');
  const tip = sats(Number(tipText.trim()));
  const balance = s => sats(s.funded_txo_sum) - sats(s.spent_txo_sum);
  const confirmed = balance(info.chain_stats);
  if (confirmed < 0) throw new Error('Invalid confirmed balance');
  return {confirmed, pending: balance(info.mempool_stats), transactions: txs.slice(0, 25).map(tx => {
    if (!/^[a-f0-9]{64}$/.test(tx.txid) || typeof tx.status?.confirmed !== 'boolean') throw new Error('Invalid transaction');
    const confirmations = tx.status.confirmed ? Math.max(0, tip - sats(tx.status.block_height) + 1) : 0;
    return {txid: tx.txid, confirmations};
  })};
}
export async function renderBitcoinReadonly(html, options, fetcher) {
  const {googleEnabled, financeOwnerEmail, user, address} = options;
  if (!googleEnabled || !financeOwnerEmail || user?.emailVerified !== true || user.banned === true ||
      typeof user.email !== 'string' || user.email.toLowerCase() !== financeOwnerEmail || !parseBybitBtcAddress(address)) return html;
  let details;
  try {
    const data = await readBitcoinAddress(address, fetcher);
    details = '<p>Подтверждённый баланс адреса: ' + (data.confirmed / 1e8).toFixed(8) + ' BTC</p>' +
      '<p>Неподтверждённое изменение: ' + (data.pending / 1e8).toFixed(8) + ' BTC</p>' +
      '<h3>История транзакций Bitcoin</h3>' + (data.transactions.length ? '<ul>' + data.transactions.map(tx => '<li>' + tx.txid + ' — подтверждений: ' + tx.confirmations + '</li>').join('') + '</ul>' : '<p>Нет транзакций в полученной истории.</p>');
  } catch {
    details = '<p role="status">Данные Bitcoin временно недоступны.</p>';
  }
  return String(html).replace('</main>', '<section id="bitcoin-readonly"><h2>Bitcoin — публичные данные адреса</h2><p>Не баланс аккаунта Bybit. Источник: Mempool.space. Только чтение, до 25 последних транзакций.</p><button type="button" id="load-bitcoin">Проверить баланс BTC</button><p>Кнопка обновляет страницу и публичные данные.</p>' + details + '</section></main>');
}
