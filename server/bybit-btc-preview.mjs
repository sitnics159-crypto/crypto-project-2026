import { createHash, timingSafeEqual } from 'node:crypto';
const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const sha256 = value => createHash('sha256').update(value).digest();

// Support the owner-supplied legacy P2PKH mainnet address type, not testnet,
// wrapped BTC or other chains. No external lookup or secret keys required.
export function parseBybitBtcAddress(raw) {
  if (typeof raw !== 'string' || !/^1[1-9A-HJ-NP-Za-km-z]{25,34}$/.test(raw)) return null;
  let n = 0n;
  for (const c of raw) n = n * 58n + BigInt(alphabet.indexOf(c));
  let hex = n.toString(16);
  if (hex.length % 2) hex = '0' + hex;
  const leading = raw.match(/^1+/)[0].length;
  const decoded = Buffer.concat([Buffer.alloc(leading), n === 0n ? Buffer.alloc(0) : Buffer.from(hex, 'hex')]);
  if (decoded.length !== 25 || decoded[0] !== 0) return null;
  const checksum = sha256(sha256(decoded.subarray(0, 21))).subarray(0, 4);
  return timingSafeEqual(checksum, decoded.subarray(21)) ? raw : null;
}

export function renderBybitBtcPreview(html, { googleEnabled, financeOwnerEmail, user, address } = {}) {
  if (!googleEnabled || !financeOwnerEmail || user?.emailVerified !== true || user.banned === true ||
      typeof user.email !== 'string' || user.email.toLowerCase() !== financeOwnerEmail) return html;
  const valid = parseBybitBtcAddress(address);
  const section = '<section id="bybit-btc-preview"><h2>Bitcoin Mainnet / BTC — Bybit</h2>' +
    (valid ? '<p>Адрес пополнения, указанный владельцем: <strong id="bybit-btc-address">' + valid + '</strong></p>' :
      '<p role="status">Реквизиты не настроены или не прошли проверку формата.</p>') +
    '<p>Только предварительная проверка реквизитов. Адрес биржевой: контроль приватного ключа не подтверждён. ' +
    'Приём платежей через проект не активирован. Не используйте реквизиты для оплаты до повторной проверки в Bybit и подтверждения зачисления.</p>' +
    '<p>Баланс аккаунта Bybit проверяется отдельно при наличии read-only API. Финансовый реестр не подключён. Переводы недоступны.</p></section>';
  // Render only in the authenticated document, never in publicly served source.
  return String(html).replace('</main>', section + '</main>');
}
