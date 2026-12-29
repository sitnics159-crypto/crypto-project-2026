import {createBitcoinProofChallenges,createBitcoinDevicePairing} from '../settlement-wallet/bitcoin-proof-challenges.mjs';
import { createPersonalAddressProofs } from '../settlement-wallet/personal-address-proofs.mjs';
import { readFile } from 'node:fs/promises';
import { createPersonalTonWatchProof } from '../settlement-wallet/personal-ton-watch-proof.mjs';
import { resolveTonOwnerKey } from '../commercial/ton-owner-key.mjs';
import { createPersonalWatchReader } from '../settlement-wallet/personal-public-watch.mjs';
import { createUsdLinkNeonService } from '../settlement-wallet/fiat-usd-link-neon.mjs';
import { createFiatOwnerService } from '../settlement-wallet/fiat-usd-neon-store.mjs';
import { createPersonalWalletStore } from '../settlement-wallet/personal-wallet-store.mjs';
import { createPersonalEthOperations } from '../settlement-wallet/personal-eth-operations.mjs';

export const PERSONAL_ORIGIN = 'https://cryptos-wallet2027.onrender.com';
const AUTH_ISSUER = 'https://ep-ancient-fog-bg5vp81z.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth';
const paths = new Set(['/account/wallet/personal/btc-pair/','/api/account/wallet/personal-btc-proof/pair-start','/api/account/wallet/personal-btc-proof/pair-exchange','/api/account/wallet/personal-btc-proof/pair-finish','/api/account/wallet/personal-btc-proof/challenge','/api/account/wallet/personal-btc-proof/verify','/account','/account.js','/account/wallet/walletconnect-bundle.mjs','/account/wallet/personal/keeper-btc-discovery.mjs','/account/wallet/personal/personal-proof-ui.mjs','/account/wallet/personal/metamask-btc-bundle.mjs','/account/wallet/personal/','/api/account/wallet/personal-proof/challenge','/api/account/wallet/personal-proof/verify','/api/account/wallet/personal-preview','/api/auth/get-session','/api/auth/sign-in/social','/api/auth/sign-out','/account/wallet/personal/personal-btc-transfer.mjs','/account/wallet/personal/personal-usdt-transfer.mjs','/account/wallet/personal/personal-ton-watch-ui.mjs','/account/wallet/personal/tonconnect-manifest.json','/api/account/wallet/personal-ton-proof/challenge','/api/account/wallet/personal-ton-proof/verify']);
paths.add('/api/account/wallet/fiat-owner/challenge');
paths.add('/api/account/wallet/fiat-owner/verify');
paths.add('/api/account/wallet/fiat-link/challenge');
paths.add('/api/account/wallet/fiat-link/verify');
paths.add('/api/account/wallet/personal-usd');
paths.add('/api/account/wallet/personal-usd/funding-session');
paths.add('/api/account/wallet/personal-usd/qr-request');
paths.add('/account/wallet/usd-qr.mjs');
paths.add('/account/wallet/personal/personal-usd-card-ui.mjs');
paths.add('/api/account/wallet/personal-eth-operations');

const fiatScripts = [
  'fiat-usd-proof-ui.mjs',
  'fiat-usd-browser-proof.mjs',
  'fiat-usd-key-storage.mjs'
];

for (const script of fiatScripts) {
  paths.add('/account/wallet/personal/' + script);
}

export const personalAccountPath = path => paths.has(path);

export async function installPersonalWalletAccount(env, server, createNeonAccount) {
  const email = (env.PERSONAL_WALLET_OWNER_EMAIL || '').trim().toLowerCase();
  const cookieSecret = env.PERSONAL_WALLET_COOKIE_SECRET;
  if (env.PERSONAL_WALLET_ORIGIN !== PERSONAL_ORIGIN || env.NEON_AUTH_BASE_URL !== AUTH_ISSUER ||
      !cookieSecret || cookieSecret.length < 32 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Error('Invalid standalone wallet configuration');
  const [{handleAuthProxyRequest}, script] = await Promise.all([
    import('@neon/auth/server'), readFile(new URL('../dist/personal-account.js', import.meta.url))
  ]);
  const headers = {'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
  const html = '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CryptoS Wallet2027</title><script type="module" src="/account.js"></script></head><body><main><h1>CryptoS Wallet2027</h1><p>Вход в личный кошелёк через Google.</p><p id="status" role="status">Проверяем сессию…</p><p id="external-login" hidden><a id="open-chrome" href="https://cryptos-wallet2027.onrender.com/account" rel="noreferrer">Открыть Chrome для входа Google</a></p><p id="external-hint" hidden>Если переход не сработал, откройте Chrome вручную и введите: https://cryptos-wallet2027.onrender.com/account. В браузере MetaMask сессия Google не переносится автоматически.</p><p><a href="/account/wallet/personal/btc-pair/">Сопряжение BTC с компьютером (без Google в MetaMask)</a></p><button id="signin" hidden>Войти через Google</button><noscript>Для входа включите JavaScript в обычном Chrome.</noscript><button id="signout" hidden>Выйти</button><p><a id="wallet" href="/account/wallet/personal/" hidden>Открыть кошелёк</a></p></main></body></html>';
  const assets = new Map([
    ['/account',{body:html,headers:{...headers,'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}}],
    ['/account.js',{body:script,headers:{...headers,'content-type':'text/javascript; charset=utf-8'}}]
  ]);
  const pairPage='<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CryptoS Wallet2027 · BTC сопряжение</title><script type="module" src="/account/wallet/personal/personal-proof-ui.mjs"></script></head><body><main><h1>BTC · Сопряжение с компьютером</h1><p>В личном кабинете на ПК нажмите «Сопряжение MetaMask BTC с телефоном». Введите показанный одноразовый код. Только подпись BIP-322, без переводов и без входа Google на этой странице.</p><label for="btc-pair-code">Код с компьютера</label><input id="btc-pair-code" type="text" autocapitalize="none" autocomplete="off" maxlength="24" spellcheck="false"><button id="btc-pair-sign" type="button">Подписать BTC в MetaMask</button><p id="btc-pair-mobile-status" role="status"></p><p><a href="/account">Личный кабинет</a></p></main></body></html>';
  assets.set('/account/wallet/personal/btc-pair/',{body:pairPage,headers:{...headers,'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"}});
  // The MetaMask proof bundle is independent of optional WalletConnect.
  // Only this exact public script is served; no payment routes or secrets.
  try {
    const metaBtc = await readFile(new URL('../dist/metamask-btc-bundle.mjs', import.meta.url));
    assets.set('/account/wallet/personal/metamask-btc-bundle.mjs',{body:metaBtc,headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
  } catch { console.warn('MetaMask BTC bundle unavailable'); }
  // Reuse the existing WalletConnect build, without enabling payment routes.
  const wcProjectId = (env.WALLETCONNECT_PROJECT_ID || '').trim();
  if (/^[a-f0-9]{32}$/i.test(wcProjectId)) {
    const bundle = await readFile(new URL('../dist/walletconnect-bundle.mjs', import.meta.url));
    assets.set('/account/wallet/walletconnect-bundle.mjs',{body:bundle,headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
        for (const script of [
      'personal-eth-transfer.mjs',
      'personal-eth-transfer-ui.mjs'
    ]) {
      assets.set('/account/wallet/personal/' + script, {
        body: await readFile(
          new URL('../settlement-wallet/' + script, import.meta.url)
        ),
        headers: {
          ...headers,
          'content-type': 'text/javascript; charset=utf-8'
        }
      });
    }
    assets.set('/account/wallet/personal/personal-proof-ui.mjs',{body:await readFile(new URL('../settlement-wallet/personal-proof-ui.mjs', import.meta.url)),headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
    assets.set('/account/wallet/personal/keeper-btc-discovery.mjs',{body:await readFile(new URL('../wallet/keeper-btc-discovery.mjs', import.meta.url)),headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
  }
  let personalWalletStore = null;
  let personalEthOperations = null;
  let personalFiatOwnerService = null;
let personalFiatLinkService = null;
  const storageLog = reason => console.info(JSON.stringify({event:'personal_wallet_storage',reason}));
  storageLog(env.PERSONAL_WALLET_PERSISTENCE_ENABLED === 'true' ? 'storage_enabled' : 'storage_disabled');
  // DB credentials belong exclusively to the isolated personal-wallet role.
  // Keep disabled until migration and grants have been reviewed and applied.
  if (env.PERSONAL_WALLET_PERSISTENCE_ENABLED === 'true') {
    const url = new URL(env.PERSONAL_WALLET_DATABASE_URL);
    if (!['postgres:','postgresql:'].includes(url.protocol) || url.username !== 'personal_wallet_app' ||
        url.hostname !== 'ep-ancient-fog-bg5vp81z-pooler.c-9.eu-central-1.aws.neon.tech' || url.pathname !== '/neondb' || !url.password) throw Error('Invalid personal wallet database');
    for (const key of ['sslmode','sslcert','sslkey','sslrootcert','ssl','uselibpqcompat']) url.searchParams.delete(key);
    const {Pool} = await import('pg');
    const db = new Pool({connectionString:url.href,ssl:{rejectUnauthorized:true},max:2,connectionTimeoutMillis:15000,query_timeout:5000,statement_timeout:5000});
    db.on('error',()=>{});
    server.once('close',()=>{void db.end();});
    try { await db.query('SELECT 1 FROM personal_wallet.addresses LIMIT 0'); } catch (error) { storageLog('database_connection_failed:' + (typeof error.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(error.code) ? error.code : 'UNKNOWN')); throw error; }
    storageLog('database_connected');
    const withTransaction = async work=>{
      const client=await db.connect();
      try { await client.query('BEGIN'); const result=await work(client); await client.query('COMMIT'); storageLog('transaction_committed'); return result; }
      catch(error){ storageLog('transaction_failed'); await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    };

    personalWalletStore = createPersonalWalletStore({withTransaction,receiptEvidenceReadEnabled:env.PERSONAL_USD_RECEIPT_EVIDENCE_READ_ENABLED==='true'});
      personalEthOperations = createPersonalEthOperations({withTransaction});

    if (env.PERSONAL_FIAT_OWNER_PROOF_ENABLED === 'true') {
      try {
        await db.query(
          'SELECT public_key FROM personal_wallet.fiat_usd_owner_keys LIMIT 0'
        );

        await db.query(
          'SELECT challenge_digest FROM personal_wallet.fiat_usd_consumed_challenges LIMIT 0'
        );

        personalFiatOwnerService = createFiatOwnerService({
          withTransaction
        });

        console.info('Fiat owner proof enabled');

        if (env.PERSONAL_FIAT_LINK_INTENT_ENABLED === 'true') {
            try {
                const persistenceEnabled = env.PERSONAL_FIAT_LINK_PERSISTENCE_ENABLED === 'true';
                if (persistenceEnabled) await db.query(
                    'SELECT challenge, signature, owner_id, connection_id, signed_at FROM personal_wallet.fiat_usd_link_consents LIMIT 0'
                );
                personalFiatLinkService = createUsdLinkNeonService({
                    persistenceEnabled,
                    withTransaction,
                    connectionId: env.PERSONAL_FIAT_LINK_CONNECTION_ID
                });
            } catch {
                console.warn('Fiat link intent unavailable');
            }
        }
      } catch {
        console.warn('Fiat owner proof storage unavailable');
      }
    }
  }

  if (personalFiatOwnerService) {
    try {
      for (const script of fiatScripts) {
        const body = await readFile(
          new URL('../settlement-wallet/' + script, import.meta.url)
        );

        assets.set('/account/wallet/personal/' + script, {
          body,
          headers: {...headers, 'content-type':'text/javascript; charset=utf-8'}
        });
      }
    } catch {
      personalFiatOwnerService = null;
      console.warn('Fiat proof scripts unavailable');
    }
  }

  // QR is an exact, built public asset; it receives only a verified checkout URL.
  try {
    assets.set('/account/wallet/usd-qr.mjs',{body:await readFile(new URL('../dist/usd-qr.mjs', import.meta.url)),headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
  } catch { console.warn('USD QR bundle unavailable'); }
  assets.set('/account/wallet/personal/personal-usd-card-ui.mjs',{body:await readFile(new URL('../settlement-wallet/personal-usd-card-ui.mjs', import.meta.url)),headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
  const personalTonWatchProof = createPersonalTonWatchProof({address:env.PERSONAL_WALLET_WATCH_TON?.trim(),resolveTrustedKey:address=>resolveTonOwnerKey(address,{allowCandidate:true,env})});
  assets.set('/account/wallet/personal/personal-btc-transfer.mjs',{body:await readFile(new URL('../settlement-wallet/personal-btc-transfer.mjs',import.meta.url)),headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
  assets.set('/account/wallet/personal/personal-usdt-transfer.mjs',{body:await readFile(new URL('../settlement-wallet/personal-usdt-transfer.mjs',import.meta.url)),headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
  assets.set('/account/wallet/personal/personal-ton-watch-ui.mjs',{body:await readFile(new URL('../settlement-wallet/personal-ton-watch-ui.mjs',import.meta.url)),headers:{...headers,'content-type':'text/javascript; charset=utf-8'}});
  assets.set('/account/wallet/personal/tonconnect-manifest.json',{body:JSON.stringify({url:PERSONAL_ORIGIN,name:'CryptoS Wallet2027',iconUrl:'https://avatars.githubusercontent.com/u/359139780?v=4'}),headers:{...headers,'content-type':'application/json; charset=utf-8','access-control-allow-origin':'*'}});
  const configuredEthAddress = env.PERSONAL_WALLET_WATCH_ETH?.trim();
  const personalAddressProofs = configuredEthAddress && personalWalletStore && assets.has('/account/wallet/walletconnect-bundle.mjs') ? createPersonalAddressProofs({origin:PERSONAL_ORIGIN,configuredEthAddress,resolveTrustedTonKey:async()=>null}) : null;
  console.info(JSON.stringify({
    event:'personal_eth_qr_configuration',
    projectIdPresent:wcProjectId.length>0,
    projectIdFormatValid:/^[a-f0-9]{32}$/i.test(wcProjectId),
    qrBundleLoaded:assets.has('/account/wallet/walletconnect-bundle.mjs'),
    proofUiLoaded:assets.has('/account/wallet/personal/personal-proof-ui.mjs'),
    ethAddressConfigured:!!configuredEthAddress,
    ethAddressFormatValid:/^0x[a-fA-F0-9]{40}$/.test(configuredEthAddress||''),
    storageReady:!!personalWalletStore,
    proofEnabled:!!personalAddressProofs
  }));
  let personalBitcoinProof=null,personalBtcPairing=null;
  try{const configuredAddress=env.PERSONAL_WALLET_WATCH_BTC?.trim();personalBitcoinProof=createBitcoinProofChallenges({configuredAddress});personalBtcPairing=createBitcoinDevicePairing({configuredAddress});}catch{}
  const handle = createNeonAccount({personalBitcoinProof,personalBtcPairing,standaloneBtcAddress:personalBitcoinProof?env.PERSONAL_WALLET_WATCH_BTC?.trim():null,origin:PERSONAL_ORIGIN,assets,googleEnabled:true,identityOnly:true,hidePersonalTon:true,personalAddressProofs,personalWalletConnectProjectId:wcProjectId,standaloneEthAddress:personalAddressProofs?configuredEthAddress:null,personalTonWatchProof,financeOwnerEmail:email,
    personalWalletStore,personalEthOperations,personalFiatOwnerService,personalFiatLinkService,personalFiatSnapshots:env.PERSONAL_USD_SNAPSHOTS_JSON??null,personalWatchReader:createPersonalWatchReader(env),proxy:(request,path)=>handleAuthProxyRequest({request,path,baseUrl:AUTH_ISSUER,cookieSecret,sameSite:'lax'}),
    loadSubscription:async()=>{throw Error('Commercial data unavailable');}});
  return {origin:PERSONAL_ORIGIN,personalOnly:true,handle:request=>personalAccountPath(new URL(request.url).pathname)?handle(request):Response.json({error:'not_found'},{status:404,headers})};
}
