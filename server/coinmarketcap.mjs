// Server-only adapter. Never expose CMC_API_KEY to clients.
export async function fetchCmcQuotes({ apiKey = process.env.CMC_API_KEY, fetchImpl = globalThis.fetch } = {}) {
  if (!apiKey) throw new Error('CMC_API_KEY is not configured');
  const url = 'https://pro-api.coinmarketcap.com/v1/cryptocurrency/quotes/latest?symbol=BTC,ETH&convert=USD';
  const response = await fetchImpl(url, {
    headers: { 'X-CMC_PRO_API_KEY': apiKey, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
    redirect: 'error'
  });
  if (!response.ok) throw new Error('CoinMarketCap HTTP ' + response.status);
  const body = await response.json();
  if (body.status?.error_code !== 0) throw new Error('CoinMarketCap API error');
  const quotes = ['BTC', 'ETH'].map(symbol => {
    const quote = body.data?.[symbol]?.quote?.USD;
    if (!Number.isFinite(quote?.price) || quote.price <= 0 || !Number.isFinite(Date.parse(quote.last_updated))) {
      throw new Error('Invalid CoinMarketCap quote: ' + symbol);
    }
    return { symbol, currency: 'USD', price: quote.price, updatedAt: quote.last_updated };
  });
  return { source: 'CoinMarketCap', endpoint: '/v1/cryptocurrency/quotes/latest', httpStatus: response.status, fetchedAt: new Date().toISOString(), quotes };
}
