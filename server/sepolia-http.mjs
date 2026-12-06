import { initializeReceiptInbox } from './commercial-db-receipts.mjs';
import { installSubscriptionSchema } from './commercial-db-subscriptions.mjs';
import { verifyCommercialPersistence } from './commercial-db-persistence.mjs';
import { probeCommercialDatabase } from './commercial-db.mjs';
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
import { installNeonAccount } from './neon-account.mjs';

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

export function createSepoliaHttpServer({ preview, mainnet, clientIdentity, account, ...options } = {}) {
  // Fixed vocabulary only: never log request URLs, headers, bodies or exception text.
  const report = (network, status, reason) => {
    try { console.warn(JSON.stringify({ event: 'api_failure', network, status, reason })); } catch {}
  };
  let active = 0;
  const allowClient = createClientRateGuard();
  const reserveStart = createNetworkStartLimits(options.now ?? Date.now);
  const handle = createBlockscoutHandler({ ...options, reserveStart: () => reserveStart('sepolia') });
  const handleMainnet = createMainnetHandler({ ...mainnet, reserveStart: () => reserveStart('mainnet') });
  const modules = new Map([['/i18n.mjs', preview?.localeModule], ['/token-balances.mjs', preview?.balanceModule], ['/insight-report.mjs', preview?.insightReport], ['/insight-report-view.mjs', preview?.insightReportView]]);
  const server = createServer(async (incoming, outgoing) => {
    const accountPath = incoming.url?.split('?', 1)[0];
    if (incoming.method === 'GET' && incoming.url === '/account' && !account?.handle) {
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
    if (account?.handle && (['/account', '/account.js'].includes(accountPath) ||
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
        for (const key of ['origin', 'content-type', 'cookie', 'sec-fetch-site']) {
          if (incoming.headers[key]) headers.set(key, incoming.headers[key]);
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
      }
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
  const server = createSepoliaHttpServer({ account, clientIdentity: process.env.RENDER === 'true' && process.env.TRUST_RENDER_CLIENT_IP === 'true' ? renderClientIdentity : undefined, apiKey: process.env.BLOCKSCOUT_API_KEY?.trim(), preview, mainnet: { enabled: process.env.MAINNET_ENABLED === 'true', apiKey: process.env.BLOCKSCOUT_MAINNET_API_KEY?.trim() || process.env.BLOCKSCOUT_API_KEY?.trim() } });
  try {
    Object.assign(account, await installNeonAccount(process.env, server));
  } catch {
    console.warn('Neon account disabled: configuration or assets unavailable');
  }
  server.listen(port, host, () => {
    console.log('Sepolia API listening on port', server.address().port);
    const nonceModeEnabled = process.env.NONCE_MAINTENANCE_MODE === 'sandbox';
    const nonceUrlPresent = Boolean(process.env.NONCE_MAINTENANCE_DATABASE_URL?.trim());
    console.log(JSON.stringify({ event: 'nonce_maintenance_config', modeEnabled: nonceModeEnabled, urlPresent: nonceUrlPresent }));
    if (nonceModeEnabled && nonceUrlPresent) {
      console.log(JSON.stringify({ event: 'nonce_maintenance_starting' }));
      let stopped = false;
      server.once('close', () => { stopped = true; });
      Promise.all([import('../commercial/nonce-maintenance.mjs'), import('pg')]).then(([{ runMaintenance }, { Client }]) => runMaintenance({
        connect: async () => {
          const client = new Client({ connectionString: process.env.NONCE_MAINTENANCE_DATABASE_URL, connectionTimeoutMillis: 10000 });
          try { await client.connect(); return client; } catch (error) { await client.end().catch(() => {}); throw error; }
        },
        sleep: ms => new Promise(resolve => { const timer = setTimeout(resolve, ms); timer.unref(); }),
        stopped: () => stopped,
        log: event => console.log(JSON.stringify(event))
      })).catch(() => console.warn(JSON.stringify({ event: 'nonce_maintenance_runner_failed' })));
    }
    if (process.env.DATABASE_URL) {
      probeCommercialDatabase().then(async status => { console.log(JSON.stringify({ event: 'commercial_database_probe', status })); if (status === 'ready') { console.log(JSON.stringify({ event: 'commercial_persistence_probe', status: await verifyCommercialPersistence() })); console.log(JSON.stringify({ event: 'commercial_subscription_schema', status: await installSubscriptionSchema() })); console.log(JSON.stringify({ event: 'commercial_receipt_inbox', status: await initializeReceiptInbox() })); } }).catch(() => console.warn('Commercial database probe failed'));
    }
    if (process.env.CHAINSTACK_STARTUP_PROBE === 'true') {
      Promise.resolve().then(async () => {
        const rpc = createSepoliaRpc({ endpoint: process.env.CHAINSTACK_SEPOLIA_RPC_URL?.trim() });
        if (!rpc) { console.log('Chainstack startup probe disabled: missing configuration'); return; }
        await rpc.verifyNetwork();
        console.log('Chainstack startup probe: Sepolia verified');
      }).catch(() => console.warn('Chainstack startup probe failed; Blockscout remains active'));
    }
  });
}
