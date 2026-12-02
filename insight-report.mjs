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

export function createReportSnapshot({address, transfers, filter, hasMore, loading, error, generatedAt, network = 'Ethereum Sepolia'}) {
  if (!['all','incoming','outgoing'].includes(filter)) throw new TypeError('Invalid filter');
  if (loading || error || transfers == null) return null;
  if (typeof hasMore !== 'boolean') throw new TypeError('Unknown pagination state');
  if (typeof generatedAt !== 'string' || !Number.isFinite(Date.parse(generatedAt))) throw new TypeError('Invalid report date');
  return {
    network: ['Ethereum Sepolia','Ethereum Mainnet'].includes(network) ? network : (()=>{throw new TypeError('Invalid network')})(),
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

// Compare loaded samples, never infer complete address histories.
export function compareAddressReports(reports) {
  if (!Array.isArray(reports) || reports.length < 2 || reports.length > 10) throw new TypeError('Expected 2 to 10 reports');
  const seen = new Set();
  return reports.map(report => {
    if (!report || !validAddress(report.address) || report.network !== 'Ethereum Sepolia' || report.source !== 'Blockscout' || report.scope !== 'loaded-token-transfer-records' || report.filter !== 'all' || typeof report.hasMore !== 'boolean' || typeof report.generatedAt !== 'string' || !Number.isFinite(Date.parse(report.generatedAt))) throw new TypeError('Invalid comparison report');
    const address = report.address.toLowerCase();
    if (seen.has(address)) throw new TypeError('Duplicate comparison address');
    seen.add(address);
    return {address,generatedAt:report.generatedAt,hasMore:report.hasMore,loaded:report.summary?.loaded,shares:directionPercentages(report.summary)};
  });
}
