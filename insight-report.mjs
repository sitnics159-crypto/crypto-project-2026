const validAddress = value => typeof value === 'string' && /^0x[0-9a-fA-F]{40}$/.test(value);
export function summarizeTransfers(address, transfers) {
  if (!validAddress(address)) throw new TypeError('Invalid Sepolia address');
  if (transfers == null) return null;
  if (!Array.isArray(transfers)) throw new TypeError('Invalid transfers');
  const target = address.toLowerCase();
  const result = { loaded: transfers.length, incoming: 0, outgoing: 0, self: 0, unknown: 0 };
  for (const item of transfers) {
    const from = item?.from?.hash, to = item?.to?.hash;
    if (!validAddress(from) || !validAddress(to)) { result.unknown++; continue; }
    const a = from.toLowerCase() === target, b = to.toLowerCase() === target;
    if (a && b) result.self++;
    else if (a) result.outgoing++;
    else if (b) result.incoming++;
    else result.unknown++;
  }
  return result;
}

export function createReportSnapshot({address, transfers, filter, hasMore, loading, error, generatedAt}) {
  if (!['all','incoming','outgoing'].includes(filter)) throw new TypeError('Invalid filter');
  if (loading || error || transfers == null) return null;
  if (typeof hasMore !== 'boolean') throw new TypeError('Unknown pagination state');
  if (typeof generatedAt !== 'string' || !Number.isFinite(Date.parse(generatedAt))) throw new TypeError('Invalid report date');
  return {
    network: 'Ethereum Sepolia',
    source: 'Blockscout',
    address: address.toLowerCase(),
    generatedAt: new Date(generatedAt).toISOString(),
    filter,
    hasMore,
    scope: 'loaded-token-transfer-records',
    summary: summarizeTransfers(address, transfers)
  };
}

// Percentages describe loaded records only; null means no observations.
export function directionPercentages(summary) {
  const keys = ['incoming','outgoing','self','unknown'];
  if (!summary || !['loaded',...keys].every(key => Number.isSafeInteger(summary[key]) && summary[key] >= 0)) throw new TypeError('Invalid report summary');
  if (keys.reduce((sum,key)=>sum+BigInt(summary[key]),0n) !== BigInt(summary.loaded)) throw new TypeError('Inconsistent report summary');
  return Object.fromEntries(keys.map(key => [key, summary.loaded === 0 ? null : summary[key] / summary.loaded * 100]));
}
