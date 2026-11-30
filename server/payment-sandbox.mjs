import { randomUUID } from 'node:crypto';

export function createSandboxInvoice({recipient, amountWei, ttlSeconds = 900, now = Date.now()} = {}) {
  if (typeof recipient !== 'string' || !/^0x[0-9a-f]{40}$/i.test(recipient) || /^0x0{40}$/i.test(recipient)) throw new TypeError('Invalid recipient');
  if (typeof amountWei !== 'string' || !/^[1-9][0-9]{0,77}$/.test(amountWei) || BigInt(amountWei) >= 2n ** 256n) throw new TypeError('Invalid amount');
  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 3600 || !Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(now + ttlSeconds * 1000)) throw new TypeError('Invalid expiry');
  return Object.freeze({id:randomUUID(), mode:'sandbox', chainId:11155111, asset:'ETH', recipient:recipient.toLowerCase(), amountWei, createdAt:now, expiresAt:now+ttlSeconds*1000, status:'pending'});
}
