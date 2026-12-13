const symbols = ['BTC', 'ETH'];
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
export function comparePrices(cmc, kraken) {
  if (!Number.isFinite(cmc) || cmc <= 0 || !Number.isFinite(kraken) || kraken <= 0) return null;
  return { difference: cmc - kraken, percent: (cmc - kraken) / kraken * 100 };
}
async function json(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000), credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json();
}
export function parseCmc(body) {
  if (body.source !== 'CoinMarketCap' || body.httpStatus !== 200 || !Array.isArray(body.quotes)) throw new Error('Invalid CMC response');
  return Object.fromEntries(symbols.map(symbol => {
    const q = body.quotes.find(q => q.symbol === symbol && q.currency === 'USD');
    if (!Number.isFinite(q?.price) || q.price <= 0 || !Number.isFinite(Date.parse(q.updatedAt))) throw new Error('Invalid quote');
    return [symbol, { price: q.price, time: q.updatedAt }];
  }));
}
export function parseKraken(body, receivedAt) {
  if (!Array.isArray(body.error) || body.error.length || !body.result) throw new Error('Invalid Kraken response');
  return Object.fromEntries(symbols.map(symbol => {
    const aliases = symbol === 'BTC' ? ['XXBTZUSD', 'XBTUSD', 'BTCUSD'] : ['XETHZUSD', 'ETHUSD'];
    const key = aliases.find(key => Object.hasOwn(body.result, key));
    const raw = body.result[key]?.c?.[0];
    const price = typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
    if (!Number.isFinite(price) || price <= 0) throw new Error('Invalid quote');
    return [symbol, { price, time: receivedAt }];
  }));
}
if (typeof document !== 'undefined') {
  const set = (id, value) => { document.getElementById(id).textContent = value; };
  const button = document.getElementById('refresh');
  let busy = false;
  async function refresh() {
    if (busy) return;
    busy = true; button.disabled = true;
    set('status', 'Updating market data…');
    try {
      const [cmc, kraken] = await Promise.allSettled([
        json('https://crypto-project-2026.onrender.com/api/market/coinmarketcap').then(parseCmc),
        json('https://api.kraken.com/0/public/Ticker?pair=XBTUSD,ETHUSD').then(body => parseKraken(body, new Date().toISOString()))
      ]);
      for (const symbol of symbols) {
        const a = cmc.status === 'fulfilled' ? cmc.value[symbol] : null;
        const b = kraken.status === 'fulfilled' ? kraken.value[symbol] : null;
        for (const [name, q] of [['cmc', a], ['kraken', b]]) {
          set(symbol + '-' + name, q ? money.format(q.price) : 'Unavailable');
          set(symbol + '-' + name + '-time', q ? new Date(q.time).toISOString() : '—');
        }
        const diff = comparePrices(a?.price, b?.price);
        set(symbol + '-diff', diff ? money.format(diff.difference) + ' (' + diff.percent.toFixed(3) + '%)' : 'Unavailable');
      }
      set('status', 'CoinMarketCap: ' + (cmc.status === 'fulfilled' ? 'Available (HTTP 200)' : 'Unavailable') + ' · Kraken: ' + (kraken.status === 'fulfilled' ? 'Available' : 'Unavailable'));
    } finally { busy = false; button.disabled = false; }
  }
  button.addEventListener('click', refresh);
  refresh();
  setInterval(() => { if (!document.hidden) refresh(); }, 60000);
}
