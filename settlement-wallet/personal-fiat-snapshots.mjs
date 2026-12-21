// Owner-reviewed external USD snapshots only. Never verify, sum, credit or move funds.
const providers = ['paypal', 'maib'];
const maxAgeMs = 24 * 60 * 60 * 1000;
const empty = provider => ({provider,currency:'USD',status:'not_configured',balanceMinor:null,observedAt:null,source:null,stale:null,providerVerified:false,contributesToBalance:false,contributesToRevenue:false});
export function readPersonalFiatSnapshots(raw, now=Date.now()) {
  const fallback = () => providers.map(empty);
  if (typeof raw !== 'string' || raw.length > 2048 || !Number.isFinite(now)) return fallback();
  try {
    const rows=JSON.parse(raw);
    if (!Array.isArray(rows) || rows.length > providers.length) return fallback();
    const byProvider=new Map();
    for (const row of rows) {
      if (!row || Array.isArray(row) || typeof row !== 'object' || Object.keys(row).length !== 5 ||
          !providers.includes(row.provider) || byProvider.has(row.provider) || row.currency !== 'USD' ||
          typeof row.balanceMinor !== 'string' || !/^(0|[1-9][0-9]{0,11})$/.test(row.balanceMinor) ||
          !['account_screen','statement'].includes(row.source) ||
          typeof row.observedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(row.observedAt)) return fallback();
      const seen=Date.parse(row.observedAt);
      if (!Number.isFinite(seen) || new Date(seen).toISOString() !== row.observedAt || seen > now) return fallback();
      byProvider.set(row.provider,{...empty(row.provider),status:'owner_reported',balanceMinor:row.balanceMinor,observedAt:row.observedAt,source:row.source,stale:now-seen>maxAgeMs});
    }
    return providers.map(provider=>byProvider.get(provider) ?? empty(provider));
  } catch { return fallback(); }
}
