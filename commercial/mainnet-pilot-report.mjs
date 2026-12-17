import { readBoundedJson } from '../server/bounded-json.mjs';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const endpoint = 'https://crypto-project-2026.onrender.com/api/mainnet/transactions/';
const validHash = value => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value) && value.startsWith('0x');
const validAddress = value => typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value) && value.startsWith('0x');
const wei = value => typeof value === 'string' && /^\d{1,78}$/.test(value) ? BigInt(value).toString() : null;

export function normalizePilotHashes(hashes) {
  if (!Array.isArray(hashes) || hashes.length < 1 || hashes.length > 20 || !Array.from(hashes).every(validHash)) {
    throw new TypeError('Expected 1 to 20 public Ethereum transaction hashes');
  }
  const normalized = hashes.map(hash => hash.toLowerCase());
  if (new Set(normalized).size !== normalized.length) throw new TypeError('Duplicate transaction hash');
  return normalized;
}

function normalizeTransaction(hash, data) {
  if (!validHash(data?.hash) || data.hash.toLowerCase() !== hash) return {hash, result:'invalid_source'};
  const address = value => validAddress(value?.hash) ? value.hash.toLowerCase() : null;
  const timestamp = typeof data.timestamp === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(data.timestamp) && Number.isFinite(Date.parse(data.timestamp))
    ? new Date(data.timestamp).toISOString() : null;
  const block = Number.isSafeInteger(data.block_number) && data.block_number >= 0 ? data.block_number : null;
  return {
    hash, result:'observed',
    status: block === null ? 'unknown' : data.status === 'ok' ? 'success' : data.status === 'error' ? 'failed' : 'unknown',
    block, timestamp, from:address(data.from), to:address(data.to),
    declaredValueWei:wei(data.value),
    actualFeeWei:data.fee?.type === 'actual' ? wei(data.fee.value) : null
  };
}

// Use the existing public server route, preserving its provider limits and
// read-only controls. No credentials, arbitrary URLs, or transaction signing.
export async function readPilotTransaction(hash, {fetcher=fetch, signal}={}) {
  const [normalized] = normalizePilotHashes([hash]);
  const timeout = AbortSignal.timeout(12000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const response = await fetcher(endpoint + normalized, {method:'GET', headers:{accept:'application/json'}, redirect:'error', signal:requestSignal});
    if (!response.ok) {
      void response.body?.cancel().catch(()=>{});
      return {hash:normalized, result:response.status === 429 ? 'rate_limited' : response.status === 404 ? 'not_found' : 'unavailable'};
    }
    return normalizeTransaction(normalized, await readBoundedJson(response));
  } catch {
    return {hash:normalized,result:signal?.aborted ? 'cancelled' : 'unavailable'};
  }
}

// Sequential bounded research; stop on throttling rather than retrying or
// switching sources. Missing data is not assumed to be zero or a success.
export async function buildPilotReport(hashes, {read=readPilotTransaction, pause=()=>delay(1100), signal, now=()=>new Date()}={}) {
  const normalized = normalizePilotHashes(hashes);
  const start = now().toISOString();
  const transactions = [];
  let stopReason;
  for (const hash of normalized) {
    if (signal?.aborted) stopReason = 'cancelled';
    if (stopReason) {
      transactions.push({hash,result:'not_attempted',reason:stopReason});
      continue;
    }
    let row;
    try { row = await read(hash,{signal}); } catch { row = {hash,result:'unavailable'}; }
    if (!row || row.hash !== hash || !['observed','invalid_source','not_found','unavailable','rate_limited','cancelled'].includes(row.result)) row = {hash,result:'invalid_source'};
    transactions.push(row);
    if (['rate_limited','cancelled'].includes(row.result)) stopReason = row.result;
    if (!stopReason && transactions.length < normalized.length) await pause();
  }
  const observed=transactions.filter(row=>row.result==='observed');
  return {
    reportVersion:'pilot-v1', network:'Ethereum Mainnet', source:'Blockscout via Crypto Project 2026 read-only API',
    sourceUrlPrefix:endpoint, explorerUrlPrefix:'https://eth.blockscout.com/tx/',
    startedAt:start, completedAt:now().toISOString(), requested:normalized.length, observed:observed.length,
    complete:observed.length===normalized.length, transactions,
    notes:['Public transaction records only; not a complete account history or audit.',
      'Complete means every requested hash returned a matching record; individual fields may still be missing.',
      'Declared value is not proof that funds were credited; a failed transaction may still consume a fee.',
      'All amounts are exact decimal strings in wei; null means unavailable, not zero.',
      'No trading, transfer, identity inference, safety certification or investment advice.']
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const report=await buildPilotReport(process.argv.slice(2));
    process.stdout.write(JSON.stringify(report,null,2)+'\n');
    if (!report.complete) process.exitCode=2;
  } catch {
    process.stderr.write('Provide 1 to 20 distinct public Ethereum Mainnet transaction hashes. No credentials.\n');
    process.exitCode=1;
  }
}
