// Internal sandbox receipt normalization; never verifies or activates a payment.
export function normalizeReceipt(input) {
  if (!input || typeof input !== 'object') throw new Error('Invalid receipt');
  const {channel, currency, amount, reference} = input;
  if (typeof amount !== 'string' || !/^[1-9][0-9]{0,35}$/.test(amount)) throw new Error('Invalid atomic amount');
  let key;
  if (channel === 'paynet') {
    if (!['EUR','GBP','MDL'].includes(currency) || typeof reference !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(reference)) throw new Error('Invalid fiat receipt');
    key = 'paynet:' + reference;
  } else if (channel === 'ethereum') {
    if (currency !== 'ETH' || typeof reference !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(reference) || input.chainId !== 1) throw new Error('Invalid Ethereum receipt');
    key = 'ethereum:1:' + reference.toLowerCase();
  } else if (channel === 'ton') {
    if (currency !== 'USDT' || input.network !== 'mainnet' || typeof reference !== 'string' || !/^[0-9a-fA-F]{64}$/.test(reference)) throw new Error('Invalid TON receipt');
    key = 'ton:mainnet:' + reference.toLowerCase();
  } else throw new Error('Unsupported channel');
  return Object.freeze({key, channel, currency, amount, status:'unverified'});
}
// Sandbox-only in-memory registry. Persistent reconciliation is a separate gate.
export function createReceiptRegistry() {
  const records = new Map();
  return Object.freeze({
    record(input) {
      const receipt = normalizeReceipt(input);
      const previous = records.get(receipt.key);
      if (previous) {
        if (previous.amount !== receipt.amount || previous.currency !== receipt.currency) throw new Error('Conflicting receipt');
        return previous;
      }
      records.set(receipt.key, receipt);
      return receipt;
    }
  });
}
