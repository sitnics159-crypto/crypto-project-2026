import { readBoundedJson } from './bounded-json.mjs';

export const ETHERLINK_SHADOWNET = Object.freeze({
  network: 'Etherlink Shadownet', chainId: 127823, currency: 'XTZ', testnet: true,
  rpc: 'https://node.shadownet.etherlink.com', explorer: 'https://shadownet.explorer.etherlink.com'
});
const hash = value => typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value);
const address = value => typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value);
const same = (a,b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
function quantity(value) {
  if (typeof value !== 'string' || !/^0x(?:0|[1-9a-fA-F][0-9a-fA-F]{0,63})$/.test(value)) throw Error('Invalid RPC quantity');
  return BigInt(value);
}
function xtz(units) {
  const scale = 10n ** 18n;
  const tail = (units % scale).toString().padStart(18,'0').replace(/0+$/,'');
  return (units / scale).toString() + (tail ? '.' + tail : '');
}
export function createEtherlinkReader({fetchImpl=globalThis.fetch, timeoutMs=8000}={}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 15000) throw Error('Invalid timeout');
  let id = 0;
  async function call(method, params) {
    const requestId = ++id;
    const response = await fetchImpl(ETHERLINK_SHADOWNET.rpc, {
      method: 'POST', redirect: 'error', credentials: 'omit',
      headers: {'Content-Type':'application/json', Accept:'application/json'},
      body: JSON.stringify({jsonrpc:'2.0', id:requestId, method, params}),
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response.ok) throw Error('Etherlink RPC unavailable');
    const data = await readBoundedJson(response, 1024 * 1024);
    if (data?.jsonrpc !== '2.0' || data.id !== requestId || data.error || !Object.hasOwn(data,'result')) throw Error('Invalid RPC response');
    return data.result;
  }
  async function verifyNetwork() {
    if (quantity(await call('eth_chainId', [])) !== BigInt(ETHERLINK_SHADOWNET.chainId)) throw Error('Unexpected Etherlink network');
    return true;
  }
  async function readTransaction(input) {
    if (!hash(input)) throw Error('Invalid transaction hash');
    const requested = input.toLowerCase();
    await verifyNetwork();
    const tx = await call('eth_getTransactionByHash',[requested]);
    if (tx === null) return {network: ETHERLINK_SHADOWNET.network, testnet:true, hash:requested, status:'not_found'};
    if (!tx || !same(tx.hash,requested) || !address(tx.from) || !(tx.to === null || address(tx.to))) throw Error('Invalid transaction response');
    const value = xtz(quantity(tx.value));
    const base = {network:ETHERLINK_SHADOWNET.network, testnet:true, currency:'XTZ', hash:requested,
      from:tx.from.toLowerCase(), to:tx.to?.toLowerCase() ?? null, declaredValue:value,
      explorer:ETHERLINK_SHADOWNET.explorer+'/tx/'+requested, source:'Etherlink public RPC'};
    const receipt = await call('eth_getTransactionReceipt',[requested]);
    if (receipt === null) return {...base,status:tx.blockHash === null && tx.blockNumber === null ? 'pending' : 'receipt_unavailable',fee:null,block:null,timestamp:null};
    if (!receipt || !same(receipt.transactionHash,requested) || !hash(tx.blockHash) || !same(receipt.blockHash,tx.blockHash) ||
      quantity(receipt.blockNumber) !== quantity(tx.blockNumber) || !same(receipt.from,tx.from) ||
      !(receipt.to === null && tx.to === null || same(receipt.to,tx.to))) throw Error('Inconsistent receipt');
    if (!['0x0','0x1'].includes(receipt.status)) throw Error('Unknown execution status');
    const gasUsed = quantity(receipt.gasUsed);
    const price = receipt.effectiveGasPrice == null ? null : quantity(receipt.effectiveGasPrice);
    const block = await call('eth_getBlockByHash',[tx.blockHash,false]);
    if (!block || !same(block.hash,tx.blockHash) || quantity(block.number) !== quantity(tx.blockNumber)) throw Error('Inconsistent block');
    const seconds = quantity(block.timestamp);
    if (seconds > 8640000000000n) throw Error('Invalid block timestamp');
    return {...base,status:receipt.status === '0x1'?'included_success':'included_failed',
      block:quantity(tx.blockNumber).toString(), timestamp:new Date(Number(seconds)*1000).toISOString(),
      fee:price === null ? null : xtz(gasUsed*price), feeBasis:'receipt_gasUsed_times_effectiveGasPrice',
      finality:'not_verified'};
  }
  async function readBalance(input) {
    if (!address(input)) throw Error('Invalid address');
    await verifyNetwork();
    const balance = xtz(quantity(await call('eth_getBalance',[input.toLowerCase(),'latest'])));
    return {network:ETHERLINK_SHADOWNET.network,testnet:true,currency:'XTZ',address:input.toLowerCase(),balance,blockTag:'latest',source:'Etherlink public RPC'};
  }
  return Object.freeze({verifyNetwork,readTransaction,readBalance});
}
