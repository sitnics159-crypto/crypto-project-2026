import { readTronUsdt } from '../wallet/tron-preview.mjs';
import { readTonPreview } from '../wallet/ton-preview.mjs';
import { readEthereumRpcBalance } from './wallet-public-rpc.mjs';
import { fetchCmcQuotes } from './coinmarketcap.mjs';
import { createSepoliaRpc } from './chainstack-sepolia.mjs';
import { createClientRateGuard } from './client-rate-guard.mjs';
import { createServer } from 'node:http';
import { isIP } from 'node:net';

// Only use the proxy header on the public Render ingress. Never fall back to X-Forwarded-For.
export function renderClientIdentity(request) {
  const values = request.headersDistinct?.['cf-connecting-ip'];
  if (!Array.isArray(values) || values.length !== 1 || !isIP(values[0])) return null;
  return new URL(`http://${isIP(values[0]) === 6 ? '[' + values[0] + ']' : values[0]}`).hostname;
}
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createBlockscoutHandler } from './blockscout-sepolia.mjs';

import { createMainnetHandler } from './blockscout-mainnet.mjs';
import { personalAccountPath } from './personal-wallet-account.mjs';

export function createNetworkStartLimits(now = Date.now) {
  let starts = [];
  return network => {
    const time = now();
    starts = starts.filter(entry => time - entry.time < 1000);
    const limit = network === 'mainnet' ? 2 : network === 'sepolia' ? 3 : 0;
    if (starts.length >= 5 || starts.filter(entry => entry.network === network).length >= limit) return false;
    starts.push({ time, network });
    return true;
  };
}

export function createSepoliaHttpServer({ preview, walletHttp, mainnet, clientIdentity, account, stripeRefund, stripeCheckout, stripeOneTime, personalOnly = false, ...options } = {}) {
  // Fixed vocabulary only: never log request URLs, headers, bodies or exception text.
  const report = (network, status, reason) => {
    try { console.warn(JSON.stringify({ event: 'api_failure', network, status, reason })); } catch {}
  };
  let active = 0;
  let cmcCache, cmcPending, cmcNextAttempt = 0;
  const walletCache = new Map();
  const cmcFetch = options.cmcFetch ?? fetchCmcQuotes;

  const allowClient = createClientRateGuard();
  const reserveStart = createNetworkStartLimits(options.now ?? Date.now);
  const handle = createBlockscoutHandler({ ...options, reserveStart: () => reserveStart('sepolia') });
  const handleMainnet = createMainnetHandler({ ...mainnet, reserveStart: () => reserveStart('mainnet') });
  const modules = new Map([['/i18n.mjs', preview?.localeModule], ['/token-balances.mjs', preview?.balanceModule], ['/insight-report.mjs', preview?.insightReport], ['/insight-report-view.mjs', preview?.insightReportView]]);
  const server = createServer(async (incoming, outgoing) => {
    outgoing.setHeader('X-Content-Type-Options', 'nosniff');
    outgoing.setHeader('Referrer-Policy', 'no-referrer');
    outgoing.setHeader('X-Frame-Options', 'DENY');
    if (process.env.RENDER === 'true') outgoing.setHeader('Strict-Transport-Security', 'max-age=31536000');
    const accountPath = incoming.url?.split('?', 1)[0];
    if (personalOnly && accountPath === '/' && ['GET','HEAD'].includes(incoming.method)) {
      outgoing.writeHead(303, {'location':'/account','cache-control':'no-store'}).end();
      return;
    }
    if (personalOnly && accountPath !== '/healthz' && !personalAccountPath(accountPath)) {
      outgoing.writeHead(404, {'cache-control':'no-store'}).end();
      return;
    }
    // Tonkeeper opens the manifest origin with its own attribution query.
    // Serve a public entry page even when the optional preview is disabled.
    if (accountPath === '/' && ['GET','HEAD'].includes(incoming.method) &&
        (!preview || new URLSearchParams(incoming.url.split('?')[1] ?? '').get('utm_source') === 'tonkeeper')) {
      outgoing.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-security-policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'"
      }).end(incoming.method === 'HEAD' ? undefined : '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Crypto Project 2026</title><main><h1>Crypto Project 2026</h1><p>Подключение Tonkeeper. Для подтверждения владения используйте авторизованный кабинет в обычном браузере.</p><p><a href="/account/wallet/">Открыть кабинет</a></p><p>Перевод средств не требуется.</p></main></html>');
      return;
    }
    // Public metadata only; no account/session data and no CORS change elsewhere.
    if (accountPath === '/tonconnect-manifest.json') {
      if (!['GET','HEAD'].includes(incoming.method)) {
        outgoing.writeHead(405, {allow:'GET, HEAD','cache-control':'no-store'}).end();
        return;
      }
      let body;
      try {
        body = readFileSync(new URL('../wallet/tonconnect-manifest.json', import.meta.url));
      } catch {
        outgoing.writeHead(503, {'cache-control':'no-store'}).end();
        return;
      }
      outgoing.writeHead(200, {'content-type':'application/json; charset=utf-8','access-control-allow-origin':'*','cache-control':'public, max-age=300'});
      outgoing.end(incoming.method === 'HEAD' ? undefined : body);
      return;
    }
    if (accountPath === '/api/stripe/test/one-time-webhook') {
      if (typeof stripeOneTime !== 'function') { outgoing.writeHead(404, {'cache-control':'no-store'}).end(); return; }
      await stripeOneTime(incoming,outgoing);
      return;
    }
    if (accountPath === '/api/stripe/test/checkout-webhook') {
      if (typeof stripeCheckout !== 'function') {
        outgoing.writeHead(404, { 'cache-control': 'no-store' }).end();
        return;
      }
      await stripeCheckout(incoming, outgoing);
      return;
    }
    if (accountPath === '/api/stripe/test/refund-webhook') {
      if (typeof stripeRefund !== 'function') {
        outgoing.writeHead(404, { 'cache-control': 'no-store' }).end();
        return;
      }
      await stripeRefund(incoming, outgoing);
      return;
    }
    if (incoming.method === 'GET' && ['/account','/account/wallet/'].includes(accountPath) && !account?.handle) {
      outgoing.writeHead(503, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
        'referrer-policy': 'no-referrer'
      }).end(`<!doctype html>
<html lang="ru">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Аккаунт — Crypto Project 2026</title>
<main>
  <h1>Аккаунт пока недоступен</h1>
  <p>Вход и просмотр подписки откроются после запуска кабинета.</p>
  <p><a href="https://sitnics159-crypto.github.io/crypto-project-2026/">Вернуться на сайт</a></p>
</main>
</html>`);
      return;
    }
    if (account?.handle && (['/account', '/account.js', '/account/settlement-wallet/personal-btc-transfer.mjs'].includes(accountPath) || accountPath?.startsWith('/account/wallet/') || accountPath?.startsWith('/account/server/') || (accountPath?.startsWith('/account/rpc-v2/') || accountPath?.startsWith('/account/ton-v3/') || accountPath?.startsWith('/account/ton-v4/')) ||
        accountPath?.startsWith('/api/account/') || accountPath?.startsWith('/api/auth/'))) {
      try {
        if (Buffer.byteLength(incoming.url) > 1024) {
          outgoing.writeHead(414, { 'cache-control': 'no-store' }).end();
          return;
        }
        let body;
        if (incoming.method === 'POST') {
          if (incoming.headers.origin !== account.origin ||
              incoming.headers['content-type']?.split(';', 1)[0] !== 'application/json') {
            outgoing.writeHead(403, { 'cache-control': 'no-store' }).end();
            return;
          }
          const chunks = [];
          let length = 0;
          for await (const chunk of incoming.iterator({ destroyOnReturn: false })) {
            length += chunk.length;
            if (length > 8192) {
              outgoing.writeHead(413, { connection: 'close', 'cache-control': 'no-store' }).end();
              return;
            }
            chunks.push(chunk);
          }
          body = Buffer.concat(chunks);
        }
        const headers = new Headers();
        for (const key of ['origin', 'content-type', 'cookie', 'sec-fetch-site', 'sec-fetch-mode', 'sec-fetch-dest', 'user-agent']) {
          if (incoming.headers[key]) headers.set(key, incoming.headers[key]);
        }
        // Forward machine credentials only to the standalone personal USD reader.
        if(personalOnly && accountPath==='/api/account/wallet/personal-usd' && incoming.headers.authorization){
          headers.set('authorization',incoming.headers.authorization);
        }
        const request = new Request(account.origin + incoming.url, {
          method: incoming.method, headers, body, signal: AbortSignal.timeout(8000)
        });
        const response = await account.handle(request);
        const responseHeaders = Object.fromEntries(response.headers);
        const cookies = response.headers.getSetCookie();
        if (cookies.length) responseHeaders['set-cookie'] = cookies;
        outgoing.writeHead(response.status, responseHeaders).end(Buffer.from(await response.arrayBuffer()));
      } catch {
        if (!outgoing.headersSent) outgoing.writeHead(503, { 'cache-control': 'no-store' });
        outgoing.end();
      }
      return;
    }
    if (incoming.url?.startsWith('/api/sepolia/') || incoming.url?.startsWith('/api/mainnet/')) {
      outgoing.setHeader('Vary', 'Origin');
      if (incoming.headers.origin === 'https://sitnics159-crypto.github.io') {
        outgoing.setHeader('Access-Control-Allow-Origin', 'https://sitnics159-crypto.github.io');
        outgoing.setHeader('Access-Control-Expose-Headers', 'Retry-After');
      }
    }
    if (walletHttp && incoming.url?.startsWith('/sandbox/')) {
      try {
        const chunks=[]; let size=0;
        for await (const chunk of incoming) {
          size+=chunk.length;
          if(size>8192){outgoing.writeHead(413,{'cache-control':'no-store'}).end();return;}
          chunks.push(chunk);
        }
        const body=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');
        const result=await walletHttp({method:incoming.method,path:incoming.url,headers:incoming.headers,body});
        outgoing.writeHead(result.status,{...result.headers,'x-content-type-options':'nosniff'}).end(JSON.stringify(result.body));
      } catch {
        if(!outgoing.destroyed) outgoing.writeHead(400,{'cache-control':'no-store'}).end();
      }
      return;
    }
    if (incoming.method !== 'GET') {
      outgoing.writeHead(405, { allow: 'GET', 'cache-control': 'no-store' }).end();
      return;
    }
    const target = incoming.url;
    if (target && Buffer.byteLength(target, 'utf8') > 4096) {
      outgoing.writeHead(414, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end();
      return;
    }
    const path = target?.split('?', 1)[0];
    if (path === '/api/market/coinmarketcap') {
      const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin' };
      if (incoming.headers.origin === 'https://sitnics159-crypto.github.io') headers['access-control-allow-origin'] = incoming.headers.origin;
      try {
        if (!cmcCache || Date.now() - cmcCache.time >= 300000) {
          if (!cmcPending && Date.now() >= cmcNextAttempt) {
            cmcNextAttempt = Date.now() + 60000;
            cmcPending = Promise.resolve().then(() => cmcFetch()).then(data => { cmcCache = { data, time: Date.now() }; }).finally(() => { cmcPending = undefined; });
          }
          if (cmcPending) await cmcPending;
          if (!cmcCache || Date.now() - cmcCache.time >= 300000) throw new Error('unavailable');
        }
        if (!outgoing.destroyed) outgoing.writeHead(200, headers).end(JSON.stringify(cmcCache.data));
      } catch {
        if (!outgoing.destroyed) outgoing.writeHead(503, { ...headers, 'retry-after': '60' }).end(JSON.stringify({ error: 'Market data temporarily unavailable' }));
      }
      return;
    }
    if (path === '/api/wallet/tron' || path === '/api/wallet/ton' || path === '/api/wallet/ethereum-owner') {
      const headers = {'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
      if (incoming.headers.origin === 'https://sitnics159-crypto.github.io') headers['access-control-allow-origin'] = incoming.headers.origin;
      let entry = walletCache.get(path);
      if (!entry || Date.now()-entry.time > 30000) {
        entry = {time:Date.now(), pending:Promise.resolve().then(()=>path.endsWith('/tron')?readTronUsdt(fetch,{diagnostics:true}):path.endsWith('/ton')?readTonPreview({server:true}):readEthereumRpcBalance()).catch(()=>null)};
        walletCache.set(path,entry);
      }
      const data = await entry.pending;
      if (!outgoing.destroyed) outgoing.writeHead(data?200:503,headers).end(JSON.stringify(data??{error:'Unavailable'}));
      return;
    }
    if (path === '/healthz') {
      outgoing.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff'
      }).end(JSON.stringify({ status: 'ok' }));
      return;
    }
    if (preview && (path === '/' || path === '/index.html' || modules.get(path) !== undefined)) {
      const isModule = modules.has(path);
      outgoing.writeHead(200, {
        'content-type': isModule ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff'
      }).end(isModule ? modules.get(path) : preview.indexHtml);
      return;
    }
    const prefix = target?.startsWith('/api/mainnet/') ? '/api/mainnet' : '/api/sepolia';
    if (!target?.startsWith(prefix + '/') || target.includes('\\')) {
      outgoing.writeHead(404, { 'cache-control': 'no-store' }).end();
      return;
    }
    const network = prefix === '/api/mainnet' ? 'mainnet' : 'sepolia';
    if (clientIdentity) {
      let allowed = false;
      try { allowed = allowClient(clientIdentity(incoming)); } catch {}
      if (!allowed) {
        report(network, 429, 'CLIENT_LIMIT');
        outgoing.writeHead(429, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '10', 'x-content-type-options': 'nosniff' }).end(JSON.stringify({ message: 'Client request limit reached' }));
        return;
      }
    }
    if (active >= 10) {
      report(network, 503, 'ACTIVE_LIMIT');
      outgoing.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '2', 'x-content-type-options': 'nosniff' }).end(JSON.stringify({ error: 'Service busy' }));
      return;
    }
    active++;
    const client = new AbortController();
    outgoing.once('close', () => {
      if (!outgoing.writableFinished) client.abort();
    });
    try {
      const request = new Request('http://localhost' + target.slice(prefix.length), {
        signal: client.signal
      });
      const response = await (prefix === '/api/mainnet' ? handleMainnet : handle)(request);
      const body = await response.text();
      if (outgoing.destroyed) return;
      if ([429, 502, 503, 504].includes(response.status)) {
        report(network, response.status, 'HANDLER_FAILURE');
      }
      outgoing.writeHead(response.status, Object.fromEntries(response.headers)).end(body);
    } catch {
      if (outgoing.destroyed) return;
      report(network, 502, 'HTTP_HANDLER_EXCEPTION');
      outgoing.writeHead(502, { 'cache-control': 'no-store' }).end();
    } finally {
      active--;
    }
  });
  // Bound slow clients and idle sockets without affecting upstream fetch timeouts.
  server.connectionsCheckingInterval = 1_000;
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.keepAliveTimeout = 5_000;
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 8787);
  const host = process.env.HOST ?? (process.env.RENDER === 'true' ? '0.0.0.0' : '127.0.0.1');
  const directory = process.env.SEPOLIA_PREVIEW_DIR;
  const preview = directory ? {
    indexHtml: readFileSync(join(directory, 'index.html')),
    balanceModule: readFileSync(join(directory, 'token-balances.mjs')),
    localeModule: readFileSync(join(directory, 'i18n.mjs')),
    insightReport: readFileSync(join(directory, 'insight-report.mjs')),
    insightReportView: readFileSync(join(directory, 'insight-report-view.mjs'))
  } : undefined;
  const account = {};
  let refundHandler, checkoutHandler, oneTimeHandler;
  let refundPending = true, checkoutPending = true, oneTimePending = true;
  const server = createSepoliaHttpServer({ account, personalOnly: process.env.PERSONAL_WALLET_STANDALONE === 'true', stripeOneTime: (req,res) => oneTimeHandler ? oneTimeHandler(req,res) : res.writeHead(oneTimePending ? 503 : 404, {'cache-control':'no-store'}).end(), stripeCheckout: (req,res) => checkoutHandler ? checkoutHandler(req,res) : res.writeHead(checkoutPending ? 503 : 404, {'cache-control':'no-store'}).end(), stripeRefund: (req,res) => refundHandler ? refundHandler(req,res) : res.writeHead(refundPending ? 503 : 404, {'cache-control':'no-store'}).end(), clientIdentity: process.env.RENDER === 'true' && process.env.TRUST_RENDER_CLIENT_IP === 'true' ? renderClientIdentity : undefined, apiKey: process.env.BLOCKSCOUT_API_KEY?.trim(), preview, mainnet: { enabled: process.env.MAINNET_ENABLED === 'true', apiKey: process.env.BLOCKSCOUT_MAINNET_API_KEY?.trim() || process.env.BLOCKSCOUT_API_KEY?.trim() } });
  server.listen(port, host, () => {
    console.log('Sepolia API listening on port', server.address().port);
    import('./commercial-startup.mjs').then(({ startCommercialInfrastructure }) => startCommercialInfrastructure(server)).catch(() => console.warn('Commercial startup unavailable'));
    if (process.env.CHAINSTACK_STARTUP_PROBE === 'true') {
      Promise.resolve().then(async () => {
        const rpc = createSepoliaRpc({ endpoint: process.env.CHAINSTACK_SEPOLIA_RPC_URL?.trim() });
        if (!rpc) { console.log('Chainstack startup probe disabled: missing configuration'); return; }
        await rpc.verifyNetwork();
        console.log('Chainstack startup probe: Sepolia verified');
      }).catch(() => console.warn('Chainstack startup probe failed; Blockscout remains active'));
    }
  });
  try {
    const { installStripeRefundReceiver } = await import('./stripe-refund-startup.mjs');
    refundHandler = await installStripeRefundReceiver(process.env, server);
  } catch {
    console.warn('Stripe Sandbox refund receiver disabled: configuration unavailable');
  } finally { refundPending = false; }
  try {
    const { installStripeCheckoutReceiver } = await import('./stripe-checkout-startup.mjs');
    checkoutHandler = await installStripeCheckoutReceiver(process.env, server);
    if (checkoutHandler) console.log('Stripe Sandbox checkout receiver ready');
  } catch {
    console.warn('Stripe Sandbox checkout receiver disabled: configuration unavailable');
  } finally { checkoutPending = false; }
  try {
    const { installStandaloneTestReceiver } = await import('./stripe-one-time-evidence-startup.mjs');
    oneTimeHandler = await installStandaloneTestReceiver(process.env,server);
    if(oneTimeHandler) console.log('Stripe isolated one-time evidence receiver ready');
  } catch { console.warn('Stripe isolated one-time evidence receiver disabled'); }
  finally { oneTimePending = false; }
  try {
    const { installNeonAccount } = await import('./neon-account.mjs');
    Object.assign(account, await installNeonAccount(process.env, server, {webhookReady:typeof checkoutHandler==='function'}));
  } catch {
    console.warn('Neon account disabled: configuration or assets unavailable');
  }
}
