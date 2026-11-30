import { randomUUID } from 'node:crypto';

export function createSandboxInvoice({recipient, payer, amountWei, ttlSeconds = 900, now = Date.now()} = {}) {
  if (typeof recipient !== 'string' || !/^0x[0-9a-f]{40}$/i.test(recipient) || /^0x0{40}$/i.test(recipient)) throw new TypeError('Invalid recipient');
  if (payer !== undefined && (typeof payer !== 'string' || !/^0x[0-9a-f]{40}$/i.test(payer) || /^0x0{40}$/i.test(payer))) throw new TypeError('Invalid payer');
  if (typeof amountWei !== 'string' || !/^[1-9][0-9]{0,77}$/.test(amountWei) || BigInt(amountWei) >= 2n ** 256n) throw new TypeError('Invalid amount');
  if (!Number.isSafeInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 3600 || !Number.isSafeInteger(now) || now < 0 || !Number.isSafeInteger(now + ttlSeconds * 1000)) throw new TypeError('Invalid expiry');
  return Object.freeze({id:randomUUID(), mode:'sandbox', chainId:11155111, asset:'ETH', recipient:recipient.toLowerCase(), payer:payer?.toLowerCase(), amountWei, createdAt:now, expiresAt:now+ttlSeconds*1000, status:'pending'});
}

 // Evidence must be obtained by a trusted server-side RPC adapter, never from a client.
export function verifySandboxEvidence(invoice, evidence, now = Date.now()) {
  if (invoice?.mode !== 'sandbox' || invoice.chainId !== 11155111 || invoice.status !== 'pending' || invoice.asset !== 'ETH') return false;
  if (!Number.isSafeInteger(now) || now < invoice.createdAt || now > invoice.expiresAt) return false;
  if (!evidence || evidence.chainId !== 11155111 || evidence.success !== true || evidence.asset !== 'ETH') return false;
  if (typeof evidence.hash !== 'string' || !/^0x[0-9a-f]{64}$/i.test(evidence.hash)) return false;
  if (typeof evidence.recipient !== 'string' || evidence.recipient.toLowerCase() !== invoice.recipient || evidence.amountWei !== invoice.amountWei) return false;
  if (invoice.payer !== undefined && (typeof evidence.sender !== 'string' || evidence.sender.toLowerCase() !== invoice.payer)) return false;
  if (!Number.isSafeInteger(evidence.confirmations) || evidence.confirmations < 12) return false;
  return Number.isSafeInteger(evidence.timestamp) && evidence.timestamp >= invoice.createdAt && evidence.timestamp <= now && evidence.timestamp <= invoice.expiresAt;
}
