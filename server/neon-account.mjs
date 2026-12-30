import {createWallet2026BitcoinProof} from './wallet2026-btc-proof.mjs';
import { createUsdQrRequest } from '../settlement-wallet/independent-usd-qr.mjs';
import { isFundingRequestId } from '../settlement-wallet/personal-usd-funding.mjs';
import { usdCardProcessingStatus } from '../settlement-wallet/usd-card-processing-status.mjs';
import { readIndependentUsd } from '../settlement-wallet/independent-usd.mjs';
import { createPersonalUsdApi, createPersonalUsdKeyAuthorizer } from '../settlement-wallet/personal-usd-api.mjs';
import { createUsdProviderRegistry } from '../settlement-wallet/usd-provider-registry.mjs';
import { installProductionManualOrders, probeProductionManualOrders } from './manual-order-startup.mjs';
import { readFile } from 'node:fs/promises';
import { isEmbeddedMobileAuth, accountEntryURL } from '../account/browser-auth.mjs';
import { accountReadiness } from './account-readiness.mjs';
import { effectiveLaunchPlan } from '../commercial/subscriptions.mjs';
import { LAUNCH_CATALOG } from '../commercial/launch-catalog.mjs';
import { launchAllows } from '../commercial/launch-entitlements.mjs';
import { readBoundedJson } from './bounded-json.mjs';
import { createTonSessionChallenge } from '../commercial/ton-session-challenge.mjs';
import { OWNER as TON_FINANCIAL_OWNER } from '../commercial/ton-owner-proof.mjs';
import { resolveTonOwnerKey } from '../commercial/ton-owner-key.mjs';
import { createEthereumSessionChallenge } from '../commercial/ethereum-owner-proof.mjs';

import { createTronSessionChallenge } from '../commercial/tron-owner-proof.mjs';
import { createWalletRegistry } from './wallet-registry.mjs';
import { renderBitcoinReadonly } from './bitcoin-readonly.mjs';
import { renderBybitBtcPreview } from './bybit-btc-preview.mjs';
import { renderBybitAccountReadonly } from './bybit-account-readonly.mjs';
import { installUsdWalletConnection } from './usd-wallet-connection.mjs';
import { createUsdWalletReader } from './usd-wallet-reader.mjs';
import { createReportFinanceReader } from './report-finance.mjs';
import { createSettlementPreview } from '../settlement-wallet/preview.mjs';
import { renderPersonalWalletPage } from '../settlement-wallet/page.mjs';
import { createPersonalWalletStore } from '../settlement-wallet/personal-wallet-store.mjs';
import { createPersonalAddressProofs } from '../settlement-wallet/personal-address-proofs.mjs';
import { readPersonalCryptoBalance } from '../settlement-wallet/personal-crypto-balance.mjs';

const routes = new Map([
  ['/api/auth/sign-up/email', 'POST'],
  ['/api/auth/sign-in/email', 'POST'],
  ['/api/auth/sign-out', 'POST'],
  ['/api/auth/get-session', 'GET'],
  ['/api/auth/email-otp/send-verification-otp', 'POST'],
  ['/api/auth/email-otp/verify-email', 'POST'],
  ['/api/auth/email-otp/request-password-reset', 'POST'],
  ['/api/auth/email-otp/reset-password', 'POST']
]);
const privateHeaders = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer'
};
const json = (status, value) => Response.json(value, { status, headers: privateHeaders });

// Optional owner-only transfer instructions. Never store or return full card PAN, PIN or CVV.
export function parseManualPaynet(raw) {
  try {
    if (typeof raw !== 'string' || raw.length > 1024) return null;
    const data = JSON.parse(raw);
    const iban = value => {
      if (typeof value !== 'string' || !/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(value)) return false;
      let remainder = 0;
      for (const c of value.slice(4) + value.slice(0,4)) {
        for (const digit of /[A-Z]/.test(c) ? String(c.charCodeAt(0)-55) : c) remainder = (remainder*10+Number(digit))%97;
      }
      return remainder === 1;
    };
    if (!data || Object.keys(data).length !== 7 ||
        !/^[0-9]{4}$/.test(data.last4) || typeof data.last4 !== 'string' ||
        !/^[0-9]{6,20}$/.test(data.wallet) || typeof data.wallet !== 'string' ||
        typeof data.beneficiary !== 'string' || !/^[A-Za-z][A-Za-z .'-]{1,99}$/.test(data.beneficiary) ||
        !iban(data.mdlIban) || !data.mdlIban.startsWith('MD') ||
        !iban(data.eurIban) ||
        typeof data.mdlBic !== 'string' || !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(data.mdlBic) ||
        typeof data.eurBic !== 'string' || !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(data.eurBic)) return null;
    const {last4,wallet,beneficiary,mdlIban,mdlBic,eurIban,eurBic}=data;
    return Object.freeze({last4,wallet,beneficiary,mdlIban,mdlBic,eurIban,eurBic});
  } catch { return null; }
}

export function createFinanceReader(db) {
 return async()=>{
  const {rows}=await db.query('SELECT channel,currency,decimals,purpose,receipt_count::text,amount_atomic::text FROM owner_finance.totals ORDER BY channel,currency,purpose');
  if(!Array.isArray(rows)||rows.length>28)throw Error('Invalid finance totals');
  return rows.map(({channel,currency,decimals,purpose,receipt_count,amount_atomic})=>{
   if(!((channel==='paynet_bank'&&['EUR','MDL','GBP'].includes(currency)&&decimals===2)||(channel==='ethereum'&&currency==='ETH'&&decimals===18)||(channel==='ton'&&currency==='USDT'&&decimals===6)||(['bank_transfer','licensed_payment_provider'].includes(channel)&&currency==='USD'&&decimals===2))||!['revenue','investment','sponsorship','unclassified'].includes(purpose)||typeof receipt_count!=='string'||!/^[1-9][0-9]{0,18}$/.test(receipt_count)||typeof amount_atomic!=='string'||!/^[1-9][0-9]{0,54}$/.test(amount_atomic))throw Error('Invalid finance row');
   return {channel,currency,decimals,purpose,count:receipt_count,amountAtomic:amount_atomic};
  });
 };
}
const WALLETCONNECT_CONNECT_SOURCES = ' https://relay.walletconnect.com wss://relay.walletconnect.com https://relay.walletconnect.org wss://relay.walletconnect.org https://rpc.walletconnect.com https://rpc.walletconnect.org https://api.web3modal.org https://api.reown.com https://pulse.walletconnect.org https://pulse.walletconnect.com';

export function createNeonAccount({ origin, proxy, loadSubscription, assets, startTestCheckout, bindIdentity, googleEnabled = false, identityOnly = false, financeOwnerEmail = '', manualPaynet = null, loadFinance = null, loadReportFinance = null, usdWalletDb = null, wallet2026BitcoinProof = null, wallet2026BitcoinTransferEnabled = false, tonChallenge = null, ethereumChallenge = null, tronChallenge = null, walletRegistry = null, requestManualOrder = null, bybitBtcAddress = null, bybitAccountReadonly = {}, personalFiatSnapshots = process.env.PERSONAL_USD_SNAPSHOTS_JSON ?? null, personalAddressProofs = null, personalWalletStore = null, personalEthOperations = null, personalBalanceReader = readPersonalCryptoBalance, personalWalletConnectProjectId = '', personalWatchReader = null, personalTonWatchProof = null, hidePersonalTon = false, standaloneEthAddress = null, standaloneBtcAddress = null, personalBitcoinProof = null, personalBtcPairing = null, personalFiatOwnerService = null, personalFiatLinkService = null, personalUsdApi = identityOnly ? createPersonalUsdApi() : null, personalUsdKeyAuthorizer = identityOnly ? createPersonalUsdKeyAuthorizer() : null, personalUsdFundingCheckout = null }) {
  let active = 0;
  // Only the configured authenticated owner can read or publish this short-lived handoff.
  let tonHandoff = null;
  return async function account(request) {
    const { pathname, search } = new URL(request.url);
    // Neon OAuth returns to the account page with a one-time verifier.
    // Exchange it only through the managed provider, with its challenge cookie.
    const callback = new URL(request.url);
    if (googleEnabled &&
        pathname === '/account' && request.method === 'GET' &&
        callback.searchParams.has('neon_auth_session_verifier')) {
      const headers = new Headers(privateHeaders);
      headers.set('location', origin + '/account');
      const fail = () => {
        headers.set('location', origin + '/account?auth=retry');
        return new Response(null, {status:303, headers});
      };
      const verifier = callback.searchParams.getAll('neon_auth_session_verifier');
      const cookies = request.headers.get('cookie') ?? '';
      if (verifier.length !== 1 || !/^[A-Za-z0-9_-]{1,256}$/.test(verifier[0]) ||
          !/(?:^|;\s*)__Secure-neon-auth\.session_chall(?:a|e)nge=/.test(cookies) ||
          (request.headers.get('origin') && request.headers.get('origin') !== origin)) {
        console.warn('Sandbox OAuth callback: invalid or missing challenge');
        return fail();
      }
      if (active >= 8) return fail();
      active++;
      try {
        const target = new URL(origin + '/api/auth/get-session');
        target.searchParams.set('neon_auth_session_verifier', verifier[0]);
        target.searchParams.set('disableCookieCache', 'true');
        const upstream = await proxy(new Request(target, {
          headers: {cookie:cookies, origin}, signal:request.signal
        }), 'get-session');
        if (!upstream.ok) {
          console.warn('Sandbox OAuth callback: exchange rejected', upstream.status);
          return fail();
        }
        const data = await readBoundedJson(upstream, 64 * 1024);
        if (!data?.session || typeof data?.user?.id !== 'string' ||
            data.session.userId !== data.user.id) return fail();
        for (const cookie of upstream.headers.getSetCookie()) headers.append('set-cookie', cookie);
        console.info('Sandbox OAuth callback: managed session exchanged');
        return new Response(null, {status:303, headers});
      } catch {
        console.warn('Sandbox OAuth callback: exchange unavailable');
        return fail();
      } finally { active--; }
    }
    const asset = assets.get(pathname);
    const isWallet = pathname === '/account/wallet/';
    // Allow only bounded attribution tags on the two wallet documents.
    // Never relax the query policy for auth, handoff, payment or other APIs.
    const isTronSigningPage = pathname === '/account/wallet/tron-sign.html';
    const trackingKeys = new Set(['utm_source','utm_medium','utm_campaign','utm_term','utm_content']);
    const validWalletTracking = request.method === 'GET' && [...callback.searchParams].every(([key,value]) => trackingKeys.has(key) && /^[a-zA-Z0-9_. -]{0,128}$/.test(value) && callback.searchParams.getAll(key).length === 1);
    const walletTracking = isWallet && validWalletTracking;
    const signingTracking = isTronSigningPage && validWalletTracking;
    // The two versioned entry scripts are already public, allowlisted assets.
    // Match the exact query emitted by wallet/index.html; never extend API or HTML query policy.
    const walletEntryVersion = (pathname === '/account/wallet/tron-owner-ui.mjs' && search === '?v=1') ||
      (pathname === '/account/wallet/preview-ui.mjs' && search === '?v=ownership-status-3');
    if (asset && !isWallet && request.method === 'GET' && (!search || pathname === '/account' || walletEntryVersion || signingTracking)) {
      return new Response(asset.body, { headers: asset.headers });
    }
    const googleSignIn = googleEnabled && pathname === '/api/auth/sign-in/social';
    const isSubscription = pathname === '/api/account/subscription';
    const isManualOrder = pathname === '/api/account/manual-order';
    if (isManualOrder && (identityOnly || !googleEnabled || typeof requestManualOrder !== 'function')) return json(404,{error:'not_found'});
    const isCheckout = pathname === '/api/account/test-checkout';
    const isEntitlements = pathname === '/api/account/entitlements';
    const isFinance = pathname === '/api/account/finance';
    const isOwnership = pathname === '/api/account/wallet/ownership';
    const isPersonalWalletPage = pathname === '/account/wallet/personal/';
    const isPersonalWalletPreview = isPersonalWalletPage || pathname === '/api/account/wallet/personal-preview';
    const isPersonalUsdApi = pathname === '/api/account/wallet/personal-usd';
    const isIndependentUsdQr = pathname === '/api/account/wallet/personal-usd/qr-request';
    const isPersonalUsdFunding = isIndependentUsdQr || pathname === '/api/account/wallet/personal-usd/funding-session';
    if (isPersonalUsdFunding && !identityOnly) return json(404,{error:'not_found'});
    if (isPersonalUsdApi && (!identityOnly || !personalUsdApi)) return json(404,{error:'not_found'});
    const isFiatIssue = pathname === '/api/account/wallet/fiat-owner/challenge';
    const isFiatVerify = pathname === '/api/account/wallet/fiat-owner/verify';
    const isFiatLinkIssue =
            pathname === '/api/account/wallet/fiat-link/challenge';
        const isFiatLinkVerify =
            pathname === '/api/account/wallet/fiat-link/verify';
        const isFiatLink = isFiatLinkIssue || isFiatLinkVerify;
        const isFiatOwner = isFiatIssue || isFiatVerify || isFiatLink;

    if (isFiatOwner && (!identityOnly || !personalFiatOwnerService || (isFiatLink && !personalFiatLinkService))) {
        return json(404, {error:'not_found'});
    }

    const isPersonalProofIssue = pathname === '/api/account/wallet/personal-proof/challenge';
    const isPersonalProofVerify = pathname === '/api/account/wallet/personal-proof/verify';
    const isPersonalTonIssue = pathname === '/api/account/wallet/personal-ton-proof/challenge';
    const isPersonalTonVerify = pathname === '/api/account/wallet/personal-ton-proof/verify';
    const isPersonalTonProof = isPersonalTonIssue || isPersonalTonVerify;
    const isPersonalBtcIssue = pathname === '/api/account/wallet/personal-btc-proof/challenge';
    const isPersonalBtcVerify = pathname === '/api/account/wallet/personal-btc-proof/verify';
    const isBtcPairStart=pathname==='/api/account/wallet/personal-btc-proof/pair-start';
    const isBtcPairExchange=pathname==='/api/account/wallet/personal-btc-proof/pair-exchange';
    const isBtcPairFinish=pathname==='/api/account/wallet/personal-btc-proof/pair-finish';
    const isBtcPair=isBtcPairStart||isBtcPairExchange||isBtcPairFinish;
    if(isBtcPair&&(!identityOnly||!personalBtcPairing||!personalWalletStore))return json(404,{error:'not_found'});
    const isPersonalBtcProof = isPersonalBtcIssue || isPersonalBtcVerify || isBtcPair;
    const isPersonalProof = isPersonalBtcProof || isPersonalProofIssue || isPersonalProofVerify || isPersonalTonProof;
    const personalProofEnabled = !!personalAddressProofs && (typeof walletRegistry?.readExistingPersonalRecipients === 'function' || (identityOnly && !!standaloneEthAddress && !!personalWalletStore));
    const personalBtcEnabled = identityOnly && !!personalBitcoinProof && !!personalWalletStore && !!standaloneBtcAddress;
    const personalWcEnabled = (personalProofEnabled || personalBtcEnabled) && /^[a-f0-9]{32}$/i.test(personalWalletConnectProjectId) && assets.has('/account/wallet/walletconnect-bundle.mjs');
    if (isPersonalBtcProof ? (!identityOnly || !personalBitcoinProof) : isPersonalTonProof ? !personalTonWatchProof : isPersonalProof && !personalProofEnabled) return json(404,{error:'not_found'});
    const isPersonalEthOperations = pathname === '/api/account/wallet/personal-eth-operations';
    const personalWalletTracking = (isPersonalWalletPreview || isPersonalUsdApi) && validWalletTracking && [...callback.searchParams.keys()].every(key => key === 'utm_source');
    const isBtc2026Status = pathname === "/api/account/wallet/btc-proof/status";
    const isBtc2026Issue = pathname === "/api/account/wallet/btc-proof/challenge";
    const isBtc2026Verify = pathname === "/api/account/wallet/btc-proof/verify";
    const isBtc2026 = isBtc2026Status || isBtc2026Issue || isBtc2026Verify;

    if (isBtc2026 && (!wallet2026BitcoinProof ||
        origin !== "https://crypto-project-2026.onrender.com")) {
        return json(404, {error: "not_found"});
    }

    const isTonIssue = pathname === '/api/account/ton/challenge';
    const isTonVerify = pathname === '/api/account/ton/verify';
    const isTonHandoff = pathname === '/api/account/ton/handoff';
    const isTonProof = isTonIssue || isTonVerify || isTonHandoff;
    const isTronIssue = pathname === '/api/account/tron/challenge';
    const isTronVerify = pathname === '/api/account/tron/verify';
    const isTronHandoff = pathname === '/api/account/tron/handoff';
    const isTronProof = isTronIssue || isTronVerify || isTronHandoff;
    if (isTronProof && (!tronChallenge || !walletRegistry)) return json(404,{error:'not_found'});
    const isEthereumIssue = pathname === '/api/account/ethereum/challenge';
    const isEthereumVerify = pathname === '/api/account/ethereum/verify';
    const isEthereumProof = isEthereumIssue || isEthereumVerify;
    if (isTonProof && !tonChallenge) return json(404,{error:'not_found'});
    if (isEthereumProof && !ethereumChallenge) return json(404,{error:'not_found'});
    if (identityOnly && isCheckout) return json(404, {error:'not_found'});
    if ((search && !walletTracking && !personalWalletTracking) || (isCheckout && typeof startTestCheckout !== 'function') || (!isManualOrder && !isWallet && !isPersonalWalletPreview && !isPersonalUsdApi && !isPersonalUsdFunding && !isPersonalEthOperations && !isPersonalProof && !isFiatOwner && !isSubscription && !isCheckout && !isEntitlements && !isFinance && !isOwnership && !isTonProof && !isEthereumProof && !isTronProof && !isBtc2026 && !googleSignIn && !routes.has(pathname))) return json(404, { error: 'not_found' });
    if (request.method !== ((isTonHandoff && request.method === 'GET') || isWallet || isPersonalWalletPreview || isPersonalUsdApi || isPersonalEthOperations || isSubscription || isEntitlements || isFinance || isOwnership || isBtc2026Status ? 'GET' : (isPersonalUsdFunding || isManualOrder || isCheckout || googleSignIn || isTonProof || isEthereumProof || isTronProof || isPersonalProof || isFiatOwner || isBtc2026) ? 'POST' : routes.get(pathname))) {
      return json(405, { error: 'method_not_allowed' });
    }
    // Permit top-level wallet document navigation from external links only.
    // All API requests retain the original origin and fetch-site checks.
    const walletNavigation = (isWallet || isPersonalWalletPage) && request.method === 'GET' &&
      request.headers.get('sec-fetch-mode') === 'navigate' &&
      request.headers.get('sec-fetch-dest') === 'document';
    // A wallet document is a browser entry point, not an API.
    // Send unauthenticated users to the fixed same-origin sign-in page.
    const signInRequired = () => (isWallet || isPersonalWalletPage)
      ? new Response(null, {status:303, headers:{...privateHeaders, location:accountEntryURL(origin, googleEnabled)}})
      : json(401, {error:'sign_in_required'});
    const source = request.headers.get('origin');
    // External top-level links may reach the account entry page, but never
    // receive a protected document or bypass the origin check.
    if ((isWallet || isPersonalWalletPage) && !source && request.headers.get('sec-fetch-mode') === 'navigate' &&
        request.headers.get('sec-fetch-dest') === 'document' &&
        ['cross-site', 'same-site'].includes(request.headers.get('sec-fetch-site'))) {
      return signInRequired();
    }
    if ((source && source !== origin) || (request.method === 'POST' && source !== origin) ||
        (!walletNavigation && ['cross-site', 'same-site'].includes(request.headers.get('sec-fetch-site')))) {
      return json(403, { error: 'origin_denied' });
    }
    if (active >= 8) return json(503, { error: 'busy' });
    active++;
    try {
      // A machine credential is accepted only on the exact standalone USD GET route.
      // It never reaches the managed Google/Neon auth proxy or optional providers.
      if(isPersonalUsdApi && request.headers.has('authorization')){
        if(search || !googleEnabled || !financeOwnerEmail || !personalUsdKeyAuthorizer)return json(401,{error:'api_key_required'});
        const ownerId=personalUsdKeyAuthorizer.authenticate(request.headers.get('authorization'));
        if(!ownerId)return json(401,{error:'api_key_required'});
        const independent=await readIndependentUsd({ownerId,store:personalWalletStore,ownerService:personalFiatOwnerService});
        if(independent.ownerProofStatus!=='saved')return json(403,{error:'owner_proof_required'});
        return json(200,{wallet:'CryptoS Wallet2027',currency:'USD',mode:'read_only',authentication:'personal_api_key',
          scope:'usd:read',paymentsEnabled:false,transfersEnabled:false,total:null,providers:[],independent,cardProcessing:usdCardProcessingStatus()});
      }
      // Public, same-origin, short-lived code exchange. No account data or registry write.
      // The original owner session still performs the actual cryptographic verification.
      if(isBtcPairExchange){
        if(!request.headers.get('content-type')?.startsWith('application/json'))return json(400,{error:'invalid_request'});
        let input;try{input=await readBoundedJson(request,1024);}catch{return json(400,{error:'invalid_request'});}
        if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.code!=='string'||!/^[a-f0-9]{24}$/.test(input.code))return json(400,{error:'invalid_request'});
        if(Object.keys(input).length===1){
          const challenge=personalBtcPairing.lookup(input.code);
          return challenge?json(200,challenge):json(404,{error:'pair_unavailable'});
        }
        if(Object.keys(input).length!==2||typeof input.signature!=='string'||input.signature.length>160)return json(400,{error:'invalid_request'});
        return personalBtcPairing.submit(input.code,input.signature)?json(200,{received:true,ownershipVerified:true,persisted:false,financialActivation:false,paymentsEnabled:false}):json(403,{error:'signature_invalid'});
      }
      if (isTronHandoff) {
        const input=await readBoundedJson(request,1024);
        if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.code!=='string'||!/^[0-9a-f]{16}$/.test(input.code))return json(400,{error:'invalid_request'});
        if(Object.keys(input).length===1){
          const challenge=tronChallenge.lookup(input.code);
          return challenge?json(200,challenge):json(404,{error:'not_found'});
        }
        if(Object.keys(input).length!==2||typeof input.signature!=='string'||!/^0x[0-9a-fA-F]{130}$/.test(input.signature))return json(400,{error:'invalid_request'});
        return tronChallenge.submit(input.code,input.signature)?json(200,{received:true,verified:false}):json(404,{error:'not_found'});
      }
      if (!isManualOrder && !isWallet && !isPersonalWalletPreview && !isPersonalUsdApi && !isPersonalUsdFunding && !isPersonalEthOperations && !isPersonalProof && !isFiatOwner && !isSubscription && !isCheckout && !isEntitlements && !isFinance && !isOwnership && !isTonProof && !isEthereumProof && !isTronProof && !isBtc2026) {
        if (googleSignIn) {
          if (isEmbeddedMobileAuth(request.headers.get('user-agent') || '')) return json(400, {error:'external_browser_required'});
          const input = await readBoundedJson(request.clone(), 4096);
          if (input?.provider !== 'google' || input.callbackURL !== origin + '/account' ||
              (input.errorCallbackURL !== undefined && input.errorCallbackURL !== origin + '/account?auth=retry') ||
              Object.keys(input).some(key => !['provider','callbackURL','errorCallbackURL','disableRedirect'].includes(key))) return json(400, {error:'invalid_social_request'});
        }
        const upstreamRequest = pathname === '/api/auth/get-session'
          ? new Request(request.url + '?disableCookieCache=true', request)
          : request;
        const upstream = await proxy(upstreamRequest, pathname.slice('/api/auth/'.length));
        const headers = new Headers(privateHeaders);
        headers.set('content-type', 'application/json');
        for (const cookie of upstream.headers.getSetCookie()) headers.append('set-cookie', cookie);
        const body = upstream.body ? await readBoundedJson(upstream, 64 * 1024) : null;
        return new Response(body === null ? 'null' : JSON.stringify(body), { status: upstream.status, headers });
      }

      // The managed service checks the session on every protected request.
      const sessionRequest = new Request(origin + '/api/auth/get-session?disableCookieCache=true', {
        headers: { cookie: request.headers.get('cookie') ?? '', origin },
        signal: request.signal
      });
      const sessionResponse = await proxy(sessionRequest, 'get-session');
      if ([401, 403].includes(sessionResponse.status)) return signInRequired();
      if (!sessionResponse.ok) return json(503, { error: 'unavailable' });
      const data = await readBoundedJson(sessionResponse, 64 * 1024);
      const user = data?.user;
      if (!data?.session || typeof user?.id !== 'string' || !user.id || user.id.length > 255 ||
          data.session.userId !== user.id) return signInRequired();
      if (user.emailVerified !== true) return json(403, { error: 'verify_email' });
      if (isManualOrder) {
        if (user.banned === true) return json(403,{error:'access_denied'});
        const input = await readBoundedJson(request,1024);
        if (!input || Object.keys(input).length !== 1 || !['basic','pro','business'].includes(input.plan)) return json(400,{error:'invalid_plan'});
        return json(200,await requestManualOrder(user.id,input.plan));
      }
      if (isBtc2026) {
        if (!googleEnabled || !financeOwnerEmail ||
            user.banned === true ||
            user.email?.toLowerCase() !== financeOwnerEmail ||
            typeof data.session.id !== "string") {
          return json(403, {error: "access_denied"});
        }

        if (isBtc2026Status) {
          try {
            return json(200, {...await wallet2026BitcoinProof.status(user.id), transferEnabled: wallet2026BitcoinTransferEnabled === true});
          } catch {
            return json(503, {error: "registry_unavailable"});
          }
        }

        if (!request.headers.get("content-type")?.startsWith("application/json")) {
          return json(400, {error: "invalid_request"});
        }

        const input = await readBoundedJson(request, 1024);

        if (!input || typeof input.address !== "string") {
          return json(400, {error: "invalid_request"});
        }

        if (isBtc2026Issue) {
          try {
            return json(200, wallet2026BitcoinProof.issue(
              user.id, data.session.id, input.address
            ));
          } catch {
            return json(400, {error: "challenge_rejected"});
          }
        }

        if (typeof input.signature !== "string" || input.signature.length > 160) {
          return json(400, {error: "invalid_signature"});
        }

        try {
          const result = await wallet2026BitcoinProof.verify(
            user.id, data.session.id, input.address, input.signature
          );
          return json(result.verified ? 200 : 403, result);
        } catch {
          return json(503, {error: "registry_unavailable"});
        }
      }

      if (isTonProof) {
        if (!googleEnabled || !financeOwnerEmail || user.banned === true || typeof user.email !== 'string' || user.email.toLowerCase() !== financeOwnerEmail || typeof data.session.id !== 'string' || !data.session.id) return json(403,{error:'access_denied'});
        if (isTonHandoff && request.method === 'GET') {
          if (!tonHandoff || tonHandoff.expiresAt <= Date.now() || tonHandoff.subject !== user.id) return json(200,{link:null});
          return json(200,{link:tonHandoff.link,expiresAt:tonHandoff.expiresAt});
        }
        const input=await readBoundedJson(request,8192);
        if (!input || typeof input !== 'object' || Array.isArray(input)) return json(400,{error:'invalid_request'});
        if (isTonHandoff) {
          if (!tonHandoff || tonHandoff.subject !== user.id || tonHandoff.expiresAt <= Date.now()) return json(409,{error:'no_active_challenge'});
          if (input.cancel===true) {
            const sameSession=tonHandoff.session===data.session.id;
            const exactNonce=Object.keys(input).length===2 && typeof input.payload==='string' && input.payload===tonHandoff.payload;
            const legacyCancel=sameSession && Object.keys(input).length===1;
            // Only the authenticated owner can revoke their specific published
            // handoff across sessions. Publishing and signing remain restricted.
            if (!(legacyCancel || (exactNonce && (sameSession || tonHandoff.link)))) return json(409,{error:'no_active_challenge'});
            tonChallenge.cancel(tonHandoff.session);
            tonHandoff=null;
            console.info(JSON.stringify({event:'ton_proof',stage:'handoff_cancelled'}));
            return json(200,{ok:true});
          }
          if (tonHandoff.session !== data.session.id) return json(409,{error:'no_active_challenge'});
          try {
            if(Object.keys(input).length!==1 || typeof input.link!=='string' || input.link.length>4096)throw Error('invalid');
            const link=new URL(input.link);
            if(link.origin!=='https://app.tonkeeper.com'||link.pathname!=='/ton-connect'||link.username||link.password||link.hash||link.searchParams.get('v')!=='2'||! /^[a-f0-9]{64}$/.test(link.searchParams.get('id')??''))throw Error('invalid');
            const payload=JSON.parse(link.searchParams.get('r')??'');
            if(payload.manifestUrl!==origin+'/tonconnect-manifest.json'||!Array.isArray(payload.items)||payload.items.length!==2||!payload.items.some(x=>x.name==='ton_addr'&&x.network==='-239')||!payload.items.some(x=>x.name==='ton_proof'&&x.payload===tonHandoff.payload))throw Error('invalid');
            if(tonHandoff.link && tonHandoff.link!==link.href)return json(409,{error:'active_handoff'});
            tonHandoff.link=link.href;
            console.info(JSON.stringify({event:'ton_proof',stage:'handoff_published'}));
            return json(200,{ok:true});
          } catch {console.info(JSON.stringify({event:'ton_proof',stage:'handoff_rejected'}));return json(400,{error:'invalid_handoff'});}
        }
        if (isTonIssue) {
          if(Object.keys(input).length!==0)return json(400,{error:'invalid_request'});
          if(tonHandoff?.subject===user.id && tonHandoff.expiresAt>Date.now() && tonHandoff.link)return json(409,{error:'active_handoff'});
          const issued=tonChallenge.issue(data.session.id);
          console.info(JSON.stringify({event:'ton_proof',stage:'challenge_issued'}));
          tonHandoff={subject:user.id,session:data.session.id,payload:issued.payload,expiresAt:issued.expiresAt*1000,link:null};
          return json(200,issued);
        }
        console.info(JSON.stringify({event:'ton_proof',stage:'verify_received'}));
        // Route only a published, unexpired challenge to its issuing session.
        // Both devices must have the same independently authenticated owner identity.
        const handoff=tonHandoff;
        const shared=handoff && handoff.subject===user.id && handoff.link &&
          handoff.expiresAt>Date.now() && input.proof?.payload===handoff.payload;
        const verificationSession=shared?handoff.session:data.session.id;
        const verified=await tonChallenge.verify(verificationSession,input,reason=>console.info(JSON.stringify({event:'ton_proof',stage:'rejection_reason',reason})));
        console.info(JSON.stringify({event:'ton_proof',stage:verified?'proof_valid':'proof_rejected'}));
        if(verified && walletRegistry && input.address===TON_FINANCIAL_OWNER) {await walletRegistry.record(user.id,'ton',input.address);console.info(JSON.stringify({event:'ton_proof',stage:'registry_saved'}));}
        if(verified && tonHandoff===handoff && handoff?.session===verificationSession)tonHandoff=null;
        return json(verified?200:403,{verified,scope:'signature_only',financialActivation:false,...(walletRegistry?{persisted:verified&&input.address===TON_FINANCIAL_OWNER}:{}),...(verified&&input.address!==TON_FINANCIAL_OWNER?{candidateVerified:true,financialAddressMatch:false}:{})});
      }
      if (isEthereumProof) {
        if (!googleEnabled || !financeOwnerEmail || user.banned === true || typeof user.email !== 'string' || user.email.toLowerCase() !== financeOwnerEmail || typeof data.session.id !== 'string' || !data.session.id) return json(403,{error:'access_denied'});
        const input=await readBoundedJson(request,8192);
        if (!input || typeof input !== 'object' || Array.isArray(input)) return json(400,{error:'invalid_request'});
        if (isEthereumIssue) {
          if(Object.keys(input).length!==1||typeof input.address!=='string')return json(400,{error:'invalid_request'});
          try{return json(200,ethereumChallenge.issue(data.session.id,input.address));}catch{return json(400,{error:'invalid_address'});}
        }
        if(Object.keys(input).length!==2||typeof input.address!=='string'||typeof input.signature!=='string')return json(400,{error:'invalid_request'});
        const verified=ethereumChallenge.verify(data.session.id,input);
        if(verified && walletRegistry) await walletRegistry.record(user.id,'ethereum',input.address);
        return json(verified?200:403,{verified,scope:'signature_only',financialActivation:false,...(walletRegistry?{persisted:verified}:{})});
      }
      if (isTronProof) {
        if (!googleEnabled || !financeOwnerEmail || user.banned === true || typeof user.email !== 'string' || user.email.toLowerCase() !== financeOwnerEmail || typeof data.session.id !== 'string' || !data.session.id) return json(403,{error:'access_denied'});
        const input=await readBoundedJson(request,8192);
        if (!input || typeof input !== 'object' || Array.isArray(input)) return json(400,{error:'invalid_request'});
        if (isTronIssue) {
          if(Object.keys(input).length!==1||typeof input.address!=='string')return json(400,{error:'invalid_request'});
          try{return json(200,tronChallenge.issue(data.session.id,input.address));}catch{return json(400,{error:'invalid_address'});}
        }
        if(Object.keys(input).length!==2||typeof input.address!=='string')return json(400,{error:'invalid_request'});
        let proof=input;
        if(typeof input.code==='string'&&/^[0-9a-f]{16}$/.test(input.code)){
          const signature=tronChallenge.submitted(data.session.id,input.code);
          if(!signature)return json(409,{error:'signature_not_received'});
          proof={address:input.address,signature};
        }else if(typeof input.signature!=='string')return json(400,{error:'invalid_request'});
        const verified=tronChallenge.verify(data.session.id,proof);
        if(verified && walletRegistry){
           try{await walletRegistry.record(user.id,'tron',input.address);}
           catch(error){
             if(error?.code==='wallet_registry_conflict')return json(409,{error:'wallet_registry_conflict',verified:false,scope:'signature_only',financialActivation:false,persisted:false});
             throw error;
           }
         }
        return json(verified?200:403,{verified,scope:'signature_only',financialActivation:false,...(walletRegistry?{persisted:verified}:{})});
      }
      if (isFiatOwner) {
        if (!googleEnabled || !financeOwnerEmail ||
            user.banned === true ||
            user.email?.toLowerCase() !== financeOwnerEmail ||
            typeof data.session.id !== 'string' ||
            !data.session.id) {
            return json(403, {error:'access_denied'});
        }

        if (!request.headers.get('content-type')?.startsWith('application/json')) {
            return json(400, {error:'invalid_request'});
        }

        let input;
        try {
            input = await readBoundedJson(request, 4096);
        } catch {
            return json(400, {error:'invalid_request'});
        }

        if (!input || typeof input !== 'object' ||
            Array.isArray(input) ||
            (!isFiatLink && !['enroll','verify'].includes(input.mode))) {
            return json(400, {error:'invalid_request'});
        }

        try {
            if (isFiatLink) {
            const ctx = {
                ownerId: user.id,
                sessionId: data.session.id
            };

            if (isFiatLinkIssue) {
                if (Object.keys(input).length !== 0)
                    return json(400, {error:'invalid_request'});

                return json(200, {
                    ...personalFiatLinkService.issue(ctx),
                    ownerId: user.id
                });
            }

            if (Object.keys(input).length !== 2 ||
                !/^[A-Za-z0-9_-]{43}$/.test(input.challenge || '') ||
                !/^[A-Za-z0-9_-]{86}$/.test(input.signature || ''))
                return json(400, {error:'invalid_request'});

            const consent = await personalFiatLinkService.confirm({
                ...ctx,
                challenge: input.challenge,
                signature: input.signature
            });

            return consent
                ? json(200, consent)
                : json(403, {error:'signature_rejected'});
        }

        if (isFiatIssue) {
                if (Object.keys(input).length !== 1) {
                    return json(400, {error:'invalid_request'});
                }

                return json(200, {
                    ...personalFiatOwnerService.issue(
                        user.id, data.session.id, input.mode
                    ),
                    ownerId: user.id
                });
            }

            const allowed = input.mode === 'enroll'
                ? ['mode','challenge','signature','publicKey']
                : ['mode','challenge','signature'];

            if (Object.keys(input).some(k => !allowed.includes(k)) ||
                typeof input.challenge !== 'string' ||
                !/^[A-Za-z0-9_-]{43}$/.test(input.challenge) ||
                typeof input.signature !== 'string' ||
                !/^[A-Za-z0-9_-]{86}$/.test(input.signature)) {
                return json(400, {error:'invalid_request'});
            }

            const result = await personalFiatOwnerService.confirm({
                ownerId: user.id,
                sessionId: data.session.id,
                mode: input.mode,
                challenge: input.challenge,
                signature: input.signature,
                publicKey: input.publicKey
            });

            return result
                ? json(200, result)
                : json(403, {error:'signature_rejected'});
        } catch {
            return json(503, {error:'fiat_owner_proof_unavailable'});
        }
      }

      if (isPersonalProof) {
        if (!googleEnabled || !financeOwnerEmail || user.banned === true || typeof user.email !== 'string' || user.email.toLowerCase() !== financeOwnerEmail || typeof data.session.id !== 'string' || !data.session.id) return json(403,{error:'access_denied'});
        if(!request.headers.get('content-type')?.startsWith('application/json'))return json(400,{error:'invalid_request'});
        let input;try{input=await readBoundedJson(request,8192);}catch{return json(400,{error:'invalid_request'});}
        if(!input||typeof input!=='object'||Array.isArray(input))return json(400,{error:'invalid_request'});
        if(isPersonalBtcProof){
          if(isBtcPairStart){
            if(Object.keys(input).length!==1||typeof input.address!=='string')return json(400,{error:'invalid_request'});
            try{return json(200,personalBtcPairing.start(data.session.id,input.address));}catch{return json(400,{error:'pair_unavailable'});}
          }
          if(isBtcPairFinish){
            if(Object.keys(input).length!==1||typeof input.code!=='string')return json(400,{error:'invalid_request'});
            const result=personalBtcPairing.finish(data.session.id,input.code);
            if(result.status!=='verified')return json(200,{status:result.status,persisted:false,financialActivation:false,paymentsEnabled:false});
            try{await personalWalletStore.saveVerifiedProof(user.id,result.proof);}catch{return json(503,{error:'personal_wallet_store_unavailable',persisted:false});}
            return json(200,{status:'verified',asset:'BTC',ownershipVerified:true,persisted:true,financialActivation:false,paymentsEnabled:false});
          }
          if(isPersonalBtcIssue){
            if(Object.keys(input).length!==1 || typeof input.address!=='string')return json(400,{error:'invalid_request'});
            try{return json(200,personalBitcoinProof.issue(data.session.id,input.address));}catch{return json(400,{error:'challenge_rejected'});}
          }
          if(Object.keys(input).length!==2 || typeof input.address!=='string' || typeof input.signature!=='string')return json(400,{error:'invalid_request'});
          let proof;
          const ownershipVerified=personalBitcoinProof.verify(data.session.id,input.address,input.signature,value=>{proof=value;});
          if(!ownershipVerified)return json(403,{asset:'BTC',ownershipVerified:false,persisted:false,financialActivation:false,paymentsEnabled:false});
          if(!proof||!personalWalletStore)return json(503,{error:'personal_wallet_store_unavailable',persisted:false});
          try{await personalWalletStore.saveVerifiedProof(user.id,proof);}catch{return json(503,{error:'personal_wallet_store_unavailable',persisted:false});}
          return json(200,{asset:'BTC',ownershipVerified:true,persisted:true,financialActivation:false,paymentsEnabled:false});
        }
        if(isPersonalTonProof){
          if(isPersonalTonIssue){
            if(Object.keys(input).length!==0)return json(400,{error:'invalid_request'});
            try{return json(200,personalTonWatchProof.issue(data.session.id));}catch{return json(503,{error:'challenge_unavailable'});}
          }
          let result;
          try { result=await personalTonWatchProof.verify(data.session.id,input,personalWalletStore ? proof=>personalWalletStore.saveVerifiedProof(user.id,proof) : undefined); }
          catch { return json(503,{error:'personal_wallet_store_unavailable',persisted:false}); }
          return json(result.ownershipVerified?200:403,result);
        }
        let existing;try{existing=identityOnly && standaloneEthAddress ? [] : await walletRegistry.readExistingPersonalRecipients(user.id);}catch{return json(503,{error:'registry_unavailable'});}
        if(!Array.isArray(existing))return json(503,{error:'registry_unavailable'});
        if(isPersonalProofIssue){try{return json(200,personalAddressProofs.issue(data.session.id,input,existing));}catch{return json(400,{error:'candidate_rejected'});}}
        if(Object.keys(input).length!==2||!['ETH','TON'].includes(input.asset)||!input.proof||typeof input.proof!=='object'||Array.isArray(input.proof))return json(400,{error:'invalid_request'});
        const result=await personalAddressProofs.verify(data.session.id,input.asset,input.proof,existing);
        if(!result.ownershipVerified)return json(403,result);
        let balances;try{balances=await personalBalanceReader(result);}catch{balances=[];}
        const {challengeDigest,...publicResult}=result;
        if(personalWalletStore){
          try { await personalWalletStore.saveVerifiedProof(user.id,{asset:result.asset,address:result.address,challengeDigest}); }
          catch { return json(503,{error:'personal_wallet_store_unavailable',persisted:false}); }
        }
        return json(200,{...publicResult,persisted:!!personalWalletStore,publicBalances:balances});
      }
          if (isPersonalEthOperations) {
      if (!identityOnly || !googleEnabled ||
          !financeOwnerEmail || user.banned === true ||
          typeof user.email !== 'string' ||
          user.email.toLowerCase() !== financeOwnerEmail)
        return json(403,{error:'access_denied'});

      if (!personalEthOperations)
        return json(503,{error:'eth_store_unavailable'});

      try {
        const operations = await personalEthOperations.list(user.id);
        return json(200,{operations});
      } catch {
        return json(503,{error:'eth_store_unavailable'});
      }
    }
if (isPersonalUsdFunding) {
        if (!googleEnabled || !financeOwnerEmail || user.banned === true ||
            typeof user.email !== 'string' || user.email.toLowerCase() !== financeOwnerEmail ||
            request.headers.has('authorization')) return json(403,{error:'access_denied'});
        if (!request.headers.get('content-type')?.startsWith('application/json')) return json(400,{error:'invalid_request'});
        let input;
        try { input = await readBoundedJson(request,1024); } catch { return json(400,{error:'invalid_request'}); }
        if (!input || typeof input !== 'object' || Array.isArray(input) ||
            Object.keys(input).length !== 1 || !isFundingRequestId(input.requestId)) return json(400,{error:'invalid_request'});
        // No production adapter is installed. Do not create a transaction,
        // accept card credentials, or substitute an unverified payment link.
        if (isIndependentUsdQr) {
  try {
    if (!personalFiatOwnerService ||
        await personalFiatOwnerService.restore(user.id) !== true)
      return json(403,{error:'owner_proof_required'});
    return json(200,createUsdQrRequest());
  } catch {
    return json(503,{error:'request_unavailable'});
  }
}
if (!personalUsdFundingCheckout) return json(503,{error:'provider_not_authorized'});
        try {
          if (!personalFiatOwnerService || await personalFiatOwnerService.restore(user.id) !== true)
            return json(403,{error:'owner_proof_required'});
          const checkout = await personalUsdFundingCheckout.prepare({ownerId:user.id,requestId:input.requestId,signal:request.signal});
          return json(200,checkout);
        } catch { return json(503,{error:'checkout_unavailable'}); }
      }
      if (isPersonalUsdApi) {
        if (!googleEnabled || !financeOwnerEmail || user.banned === true || typeof user.email !== 'string' || user.email.toLowerCase() !== financeOwnerEmail) return json(403,{error:'access_denied'});
        const independent=await readIndependentUsd({ownerId:user.id,store:personalWalletStore,ownerService:personalFiatOwnerService});
        let external;
        try { external=await personalUsdApi.read(); } catch { external={wallet:'CryptoS Wallet2027',currency:'USD',mode:'read_only',paymentsEnabled:false,transfersEnabled:false,total:null,providers:[],externalStatus:'unavailable'}; }
        return json(200,{...external,independent,cardProcessing:usdCardProcessingStatus()});
      }
      if (isPersonalWalletPreview) {
        if (!googleEnabled || !financeOwnerEmail || user.banned === true || typeof user.email !== 'string' || user.email.toLowerCase() !== financeOwnerEmail) return json(403,{error:'access_denied'});
        if (isPersonalWalletPage) { let tonVerified=personalTonWatchProof?.isVerified(data.session.id)??false; let tonPersisted=false; let ethPersisted=false; let btcPersisted=false; let proofStorageUnavailable=false; let fiatLedgerRows=null;
          if(personalWalletStore){
            try { const saved=await personalWalletStore.restore(user.id); fiatLedgerRows=Array.isArray(saved.fiatSnapshots)?saved.fiatSnapshots:null; btcPersisted=identityOnly && /^bc1q[ac-hj-np-z02-9]{38}$/.test(standaloneBtcAddress||'') && saved.addresses.some(row=>row.asset==='BTC' && row.address===standaloneBtcAddress && row.verified_at!=null && Number.isFinite(new Date(row.verified_at).getTime())); ethPersisted=identityOnly && /^0x[a-fA-F0-9]{40}$/.test(standaloneEthAddress||'') && saved.addresses.some(row=>row.asset==='ETH' && typeof row.address==='string' && row.address.toLowerCase()===standaloneEthAddress.toLowerCase() && row.verified_at!=null && Number.isFinite(new Date(row.verified_at).getTime())); if(personalTonWatchProof){ tonPersisted=saved.addresses.some(row=>personalTonWatchProof.matchesSavedProof(row)); tonVerified=tonPersisted; } console.info(JSON.stringify({event:'personal_wallet_storage',reason:tonPersisted?'proof_restored':'proof_not_found'})); }
            catch { tonVerified=false; tonPersisted=false; ethPersisted=false; btcPersisted=false; proofStorageUnavailable=true; }
          }
          let fiatOwnerSaved = false;
          let fiatOwnerProofStatus = 'not_configured';
          if (personalFiatOwnerService?.restore) {
            try { const proof=await personalFiatOwnerService.restore(user.id); fiatOwnerSaved=proof===true; fiatOwnerProofStatus=proof===true?'saved':proof===false?'awaiting':'unavailable'; }
            catch { fiatOwnerProofStatus='unavailable'; }
          }
          let fiatLinkStatus = 'not_configured';
          if (personalFiatLinkService?.restore) {
            try { fiatLinkStatus = await personalFiatLinkService.restore({ownerId:user.id}); }
            catch { fiatLinkStatus = 'unavailable'; }
          }
          const watch = personalWatchReader ? await personalWatchReader().catch(()=>[]) : []; return new Response(renderPersonalWalletPage(personalFiatSnapshots,personalProofEnabled,personalWcEnabled?personalWalletConnectProjectId:'',watch,personalTonWatchProof?{verified:tonVerified,persisted:tonPersisted,address:identityOnly?personalTonWatchProof.address:null}:null,{hideTon:hidePersonalTon,standaloneEthAddress,standaloneBtcAddress:identityOnly?standaloneBtcAddress:null,ethPersisted,btcPersisted,fiatLedgerRows,btcProofEnabled:personalBtcEnabled,proofStorageUnavailable,fiatOwnerProofEnabled:!!personalFiatOwnerService,fiatLinkEnabled:!!personalFiatLinkService,fiatLinkStatus,fiatOwnerSaved,fiatOwnerProofStatus}),{headers:{...privateHeaders,'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"+((hidePersonalTon||personalProofEnabled||personalBtcEnabled||personalTonWatchProof||personalFiatOwnerService)?"; script-src 'self'"+(personalTonWatchProof?" https://unpkg.com/@tonconnect/ui@5.0.3/dist/tonconnect-ui.min.js":"")+"; connect-src 'self'"+(personalWcEnabled?WALLETCONNECT_CONNECT_SOURCES:'')+(personalTonWatchProof?" https://bridge.tonapi.io https://config.ton.org https://raw.githubusercontent.com https://tonapi.io":""):"")}}); }
        if (personalWalletStore) {
          try { return json(200,{...createSettlementPreview(personalFiatSnapshots,{hideTon:hidePersonalTon}),usdProviders:createUsdProviderRegistry().getStatus(),savedWallet:await personalWalletStore.restore(user.id)}); }
          catch { return json(503,{error:'personal_wallet_store_unavailable'}); }
        }
        return json(200,createSettlementPreview(personalFiatSnapshots,{hideTon:hidePersonalTon}));
      }
      // Ownership is independent of finance totals. Never query the ledger to
      // report wallet verification, and never expose another subject's rows.
      if (isOwnership) {
        if (!googleEnabled || !financeOwnerEmail || user.banned === true || typeof user.email !== 'string' || user.email.toLowerCase() !== financeOwnerEmail) return json(403,{error:'access_denied'});
        if (!walletRegistry) return json(503,{error:'registry_unavailable'});
        try {
          const ownership=await walletRegistry.read(user.id);
          if (!Array.isArray(ownership)) return json(503,{error:'registry_unavailable'});
          return json(200,{ownership,financialActivation:false});
        } catch {
          console.warn(JSON.stringify({event:'wallet_registry',stage:'read_unavailable'}));
          return json(503,{error:'registry_unavailable'});
        }
      }
      if (isFinance) {
        if (!googleEnabled || !financeOwnerEmail || user.banned === true || typeof user.email !== 'string' || user.email.toLowerCase() !== financeOwnerEmail) return json(403,{error:'access_denied'});
        // This readiness view intentionally cannot credit or infer real payments from test or staging ledgers.
        let ledger={status:'not_connected',totals:[]};
        if(typeof loadFinance==='function'){try{ledger={status:'available',totals:await loadFinance()};}catch{ledger={status:'unavailable',totals:[]};}}
        let reports={status:'not_connected',summary:null};
        if(typeof loadReportFinance==='function'){try{reports={status:'available',summary:await loadReportFinance()};}catch{reports={status:'unavailable',summary:null};}}
        let ownership=null;
        if(walletRegistry){try{ownership=await walletRegistry.read(user.id);}catch{ownership=null;}}
        return json(200,{ownership,mode:'read_only',coverage:'unverified',revenue:null,investments:null,ledger,reports,channels:{ethereum:'recipient_not_verified',ton:'reconciliation_not_connected',paynet:manualPaynet?'manual_transfer_only':'not_connected',card:manualPaynet?'manual_transfer_only':'not_connected'},notifications:'not_verified',manualPaynet});
      }
      const renderWallet = async () => {
        const enabled = googleEnabled && tonChallenge && walletRegistry && financeOwnerEmail &&
          user.banned !== true && typeof user.email === 'string' && user.email.toLowerCase() === financeOwnerEmail;
        let confirmed = false, ethereumConfirmed = false;
        if (enabled) {
          try {
            const rows = await walletRegistry.read(user.id);
            ethereumConfirmed = Array.isArray(rows) && rows.some(row => row.network === 'ethereum' && typeof row.address === 'string' && ['0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59','0x61a53b4908a5651e903ca8dc154bc615e821bcf3'].includes(row.address.toLowerCase()));
            confirmed = Array.isArray(rows) && rows.some(row => row.network === 'ton' && row.address === TON_FINANCIAL_OWNER);
          } catch { /* A failed read is not proof of either ownership or its absence. */ }
        }
        const body = enabled ? String(asset.body).replace("<p>Для просмотра баланса и входящих переводов подключение не требуется. TON Proof временно отложен; получение средств на самостоятельно проверенный адрес не требует подписи.</p><p role=\"status\">Подключение Tonkeeper временно отложено. Управляйте средствами только в своём кошельке.</p>", confirmed ? '<p>Подключение только для проверки владения. Переводы не выполняются.</p><p id="ton-connect-status" role="status">Владение TON подтверждено и сохранено в PostgreSQL. Повторная подпись не требуется. Переводы не включены.</p>' : '<p>Подключение только для проверки владения. Переводы не выполняются.</p><div id="ton-connect"></div><p id="ton-connect-status" role="status">Загрузка модуля TON Proof…</p><script defer src="https://unpkg.com/@tonconnect/ui@5.0.3/dist/tonconnect-ui.min.js"></script><script type="module" src="/account/ton-v4/wallet/ton-connect.mjs"></script>') : asset.body;
        const rendered = ethereumConfirmed ? String(body).replace(/(<p id="ethereum-owner-status" role="status">)[^<]*(<\/p>)/, '$1Владение Ethereum подтверждено и сохранено в PostgreSQL. Повторная подпись не требуется. Переводы не включены.$2') : body;
        const btcOptions = {googleEnabled,financeOwnerEmail,user,address:bybitBtcAddress};
        const usdtOwnerEnabled = enabled && confirmed &&
    googleEnabled && financeOwnerEmail &&
    user.banned !== true &&
    typeof user.email === 'string' &&
    user.email.toLowerCase() === financeOwnerEmail;

const usdtMarkup = usdtOwnerEnabled
    ? await readFile(new URL('../wallet/usdt-payment.html', import.meta.url), 'utf8')
    : '';

const walletRendered = usdtOwnerEnabled
    ? String(rendered).replace('</main>', usdtMarkup.replace(
    'id="wallet2026-usdt-payment"',
    'id="wallet2026-usdt-payment" data-verified="true" data-owner="' + TON_FINANCIAL_OWNER + '"'
) + '</main>')
    : rendered;

const preview = renderBybitBtcPreview(walletRendered,btcOptions);
        const [publicWallet, exchangeWallet] = await Promise.all([
          renderBitcoinReadonly(preview,btcOptions),
          renderBybitAccountReadonly('<main></main>',btcOptions,bybitAccountReadonly)
        ]);
        // Owner-only preview: live evidence remains disabled until independently verified.
        let usdPreview = '';
        if (googleEnabled && financeOwnerEmail && user.banned !== true &&
            typeof user.email === 'string' && user.email.toLowerCase() === financeOwnerEmail) {
          let status = 'Подтверждённый баланс недоступен.';
          try {
            const usd = await createUsdWalletReader(usdWalletDb)(user.id);
            if (usd.status === 'unverified') status = usdWalletDb ? 'Подключение USD проверено. Баланс USD не подтверждён.' : 'Подключение USD недоступно. Баланс USD не подтверждён.';
          } catch { /* Never display an invented zero balance. */ }
          usdPreview = '<section aria-label="Fiat USD"><h2>Fiat USD</h2><p role="status">'+status+'</p><p>Приём и перевод средств не активированы. Тестовые средства не учитываются.</p></section>';
        }
        const btc2026Markup = wallet2026BitcoinProof &&
          googleEnabled && financeOwnerEmail &&
          user.banned !== true &&
          user.email?.toLowerCase() === financeOwnerEmail
          ? `<section id="btc2026-proof">
              <h2>Bitcoin Mainnet — MetaMask</h2>
              <p>Подтверждение владения BTC через BIP-322. Без переводов.</p>
              <p id="btc2026-address"></p>
              <button id="btc2026-sign" type="button" disabled>Подтвердить BTC через MetaMask</button>
              <p id="btc2026-status" role="status">Загрузка реестра BTC…</p>
              <a href="https://link.metamask.io/dapp/crypto-project-2026.onrender.com/account/wallet/">Открыть Wallet2026 в MetaMask Mobile</a>
              <script type="module" src="/account/wallet/btc2026-proof-ui.mjs"></script>
            </section>${assets.has("/account/wallet/btc2026-payment-ui.mjs") ? `<section id="btc2026-payment">
              <h3>Получить / отправить BTC — MetaMask</h3>
              <label>Подтверждённый адрес Bitcoin Mainnet <input id="btc2026-receive" readonly></label>
              <button id="btc2026-copy" type="button" disabled>Скопировать BTC-адрес</button>
              <p>Адрес принадлежит владельцу, не является реквизитами оплаты проекта. Переводы подтверждаются отдельно в MetaMask.</p>
              <button id="btc2026-payment-connect" type="button" disabled>Подключить MetaMask для переводов BTC</button>
              <label>Адрес получателя Bitcoin Mainnet <input id="btc2026-recipient" disabled></label>
              <label>Сумма BTC <input id="btc2026-amount" inputmode="decimal" disabled></label>
              <button id="btc2026-prepare" type="button" disabled>Подготовить перевод BTC</button>
              <button id="btc2026-send" type="button" disabled>Отправить BTC через MetaMask</button>
              <p id="btc2026-payment-status" role="status">Проверка BTC-реестра…</p>
              <a id="btc2026-tx-link" hidden>Открыть транзакцию в обозревателе</a>
              <script type="module" src="/account/wallet/btc2026-payment-ui.mjs"></script>
            </section>` : ""}`
          : "";

        return new Response(String(publicWallet).replace('</main>',exchangeWallet.slice(6,-7)+usdPreview+btc2026Markup+'</main>'),{headers:asset.headers});
      };
      if (identityOnly) {
        // Session-only mode must never read, bind or mutate commercial identities.
        if (user.banned === true) return json(403, {error:'access_denied'});
        if (isWallet && googleEnabled && asset) return await renderWallet();
        if (isSubscription || isEntitlements || isCheckout || isWallet) return json(503, {error:'unavailable'});
      }
      if (bindIdentity) await bindIdentity(data);
      if (isWallet) {
        if (!googleEnabled || typeof bindIdentity !== 'function' || !asset) return json(503, {error:'unavailable'});
        return await renderWallet();
      }
      const subscription = await loadSubscription(user.id);
      const plan = effectiveLaunchPlan(subscription);
      if (isEntitlements) {
        // Preview the launch policy only; no paid feature is enabled by this response.
        const now = Date.now();
        const record = subscription && {...subscription, catalogVersion: 'launch-v1'};
        const features = Object.fromEntries(['advancedAnalytics','professionalPdf','corporateReports']
          .map(feature => [feature, launchAllows(record, feature, now)]));
        return json(200, { mode: 'preview', paidFeaturesEnabled: false, features });
      }
      if (isCheckout) {
        if (plan !== 'free') return json(409, { error: 'existing_subscription' });
        const input = await readBoundedJson(request, 1024);
        if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 1 || input.plan !== 'pro') {
          return json(400, { error: 'invalid_plan' });
        }
        const session = await startTestCheckout({ subject: user.id, planId: 'pro', amountCents: 2900, currency: 'usd' });
        const url = new URL(session?.url);
        if (session.livemode !== false || !/^cs_test_[A-Za-z0-9]+$/.test(session.id ?? '') ||
            url.origin !== 'https://checkout.stripe.com' || url.username || url.password) {
          return json(503, { error: 'unavailable' });
        }
        return json(200, { url: url.href, mode: 'test' });
      }
      return json(200, { plan, ...(plan === 'free' && typeof startTestCheckout === 'function' ? {testCheckout:true} : {}) });
    } catch {
      return json(503, { error: 'unavailable' });
    } finally {
      active--;
    }
  };
}

export function createSubscriptionReader(db, issuer) {
  return async subject => {
    const { rows } = await db.query(`
      SELECT s.plan_id AS plan, s.status, s.starts_at, s.ends_at
      FROM commercial.neon_identities AS i
      JOIN commercial.subscriptions AS s ON s.user_id = i.user_id
      WHERE i.issuer = $1 AND i.subject = $2 AND s.status = 'active'
      LIMIT 2
    `, [issuer, subject]);
    // An ambiguous or corrupt record is not equivalent to an unpaid account.
    // Reject checkout as well as plan display until authoritative data is available.
    if (!Array.isArray(rows) || rows.length > 1) throw new Error('Invalid subscription result');
    if (rows.length === 0) return undefined;
    const row = rows[0];
    const startsAtMs = row?.starts_at instanceof Date ? row.starts_at.getTime() : NaN;
    const endsAtMs = row?.ends_at instanceof Date ? row.ends_at.getTime() : NaN;
    if (row?.status !== 'active' || typeof row.plan !== 'string' ||
        !Object.hasOwn(LAUNCH_CATALOG, row.plan) ||
        !Number.isSafeInteger(startsAtMs) || !Number.isSafeInteger(endsAtMs) ||
        startsAtMs < 0 || endsAtMs <= startsAtMs) {
      throw new Error('Invalid subscription record');
    }
    return { plan: row.plan, status: row.status, startsAtMs, endsAtMs };
  };
}

export async function installNeonAccount(env, server, {webhookReady=false}={}) {
  if (env.PERSONAL_WALLET_STANDALONE === 'true') {
    const { installPersonalWalletAccount } = await import('./personal-wallet-account.mjs');
    return installPersonalWalletAccount(env, server, createNeonAccount);
  }
  if (env.COMMERCIAL_NEON_ACCOUNT !== 'true') {
    console.log(JSON.stringify(accountReadiness(env,{webhookReady})));
    return;
  }
  const origin = new URL(env.COMMERCIAL_ACCOUNT_ORIGIN);
  const productionOrigin = 'https://crypto-project-2026.onrender.com';
  const sandboxOrigin = 'https://crypto-project-2026-auth-sandbox.onrender.com';
  const isProductionOrigin = origin.origin === productionOrigin;
  const isSandboxOrigin = origin.origin === sandboxOrigin;
  if (!isProductionOrigin && !isSandboxOrigin) throw new Error('Unsupported account origin');
  // Each Render service has its own environment namespace. Production and
  // the dedicated auth-sandbox service use the same variable names but
  // independent values, databases, issuers and cookie secrets.
  // Never route a production session into the Stripe test identity or checkout worker.
  const auth = new URL(env.NEON_AUTH_BASE_URL);
  const database = new URL(env.COMMERCIAL_ACCOUNT_DATABASE_URL);
  const cookieSecret = env.NEON_AUTH_COOKIE_SECRET;
  if (isSandboxOrigin && auth.href !== 'https://ep-winter-wind-bgurmbsv.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth') throw new Error('Invalid Sandbox Auth issuer');
  if (isProductionOrigin && auth.href !== 'https://ep-ancient-fog-bg5vp81z.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth') throw new Error('Invalid Production Auth issuer');
  if (origin.origin !== env.COMMERCIAL_ACCOUNT_ORIGIN ||
      !(origin.protocol === 'https:' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin.origin)) ||
      auth.protocol !== 'https:' || !auth.hostname.includes('.neonauth.') ||
      (!auth.hostname.endsWith('.neon.tech') && !auth.hostname.endsWith('.neon.build')) ||
      auth.port || auth.username || auth.password || auth.search || auth.hash ||
      !/^\/[\w-]+\/auth$/.test(auth.pathname) ||
      !['postgres:', 'postgresql:'].includes(database.protocol) ||
      !cookieSecret || cookieSecret.length < 32) throw new Error('Invalid account configuration');

  const [{ handleAuthProxyRequest }, { Pool }, html, script] = await Promise.all([
    import('@neon/auth/server'), import('pg'),
    readFile(new URL('../account/index.html', import.meta.url)),
    readFile(new URL('../dist/account.js', import.meta.url))
  ]);
  for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'ssl', 'uselibpqcompat']) {
    database.searchParams.delete(key);
  }
  const db = new Pool({
    connectionString: database.href, ssl: { rejectUnauthorized: true }, max: 2,
    connectionTimeoutMillis: 5000, query_timeout: 5000, statement_timeout: 5000
  });
  db.on('error', () => {});
  server.once('close', () => { void db.end(); });
  let loadFinance, loadReportFinance;
  if(origin.origin==='https://crypto-project-2026.onrender.com'&&env.FINANCE_LEDGER_DATABASE_URL){
   try{
    const url=new URL(env.FINANCE_LEDGER_DATABASE_URL);
    if(!['postgres:','postgresql:'].includes(url.protocol)||url.username!=='owner_finance_reader'||url.hostname!=='ep-ancient-fog-bg5vp81z-pooler.c-9.eu-central-1.aws.neon.tech'||url.pathname!=='/neondb'||!url.password)throw Error('Invalid finance configuration');
    for(const key of ['sslmode','sslcert','sslkey','sslrootcert','ssl','uselibpqcompat'])url.searchParams.delete(key);
    const financeDb=new Pool({connectionString:url.href,ssl:{rejectUnauthorized:true},max:1,connectionTimeoutMillis:5000,query_timeout:5000,statement_timeout:5000});
    financeDb.on('error',()=>{});
    server.once('close',()=>{void financeDb.end();});
    loadFinance=createFinanceReader(financeDb);
     loadReportFinance=createReportFinanceReader(financeDb);
   }catch{console.warn('Finance ledger reader unavailable');}
  }
  const usdWalletDb = isProductionOrigin ? await installUsdWalletConnection({Pool,server,connectionString:env.USD_WALLET_DATABASE_URL}) : null;
  let bindIdentity;
  let productionBind;
  let startTestCheckout;
  if (isSandboxOrigin) {
    const { installAccountIdentity, identityFailureCode } = await import('./account-identity-startup.mjs');
    try {
      bindIdentity = await installAccountIdentity(env, server, auth.href, database);
    } catch (error) {
      console.warn(JSON.stringify({event:'sandbox_identity_startup',action:'blocked',code:identityFailureCode(error)}));
    }
    try {
      const {installAccountCheckout}=await import('./account-checkout-startup.mjs');
      startTestCheckout=await installAccountCheckout(env,server,{authIssuer:auth.href,accountDatabase:database,bindIdentity,webhookReady});
    } catch {
      console.warn('Sandbox account checkout disabled: configuration unavailable');
    }
  }
  if (isProductionOrigin) {
    try {
      const {installProductionIdentity,probeProductionIdentity}=await import('./production-identity-startup.mjs');
      if (env.COMMERCIAL_MANUAL_ORDER_PROBE_ENABLED==='true' && env.COMMERCIAL_PRODUCTION_IDENTITY_ENABLED!=='true' && env.COMMERCIAL_GOOGLE_AUTH_ENABLED!=='true' && env.COMMERCIAL_MANUAL_ORDERS_ENABLED!=='true') {
        try {
          const ready=await probeProductionIdentity(env,auth.href,database);
          console.info(JSON.stringify({event:'production_identity_connection_probe',ready}));
        } catch {
          console.warn(JSON.stringify({event:'production_identity_connection_probe',ready:false}));
        }
      }
      productionBind=await installProductionIdentity(env,server,auth.href,database);
    } catch {
      console.warn('Production identity startup: blocked');
    }
  }
  console.log(JSON.stringify(accountReadiness(env,{webhookReady,identityReady:isSandboxOrigin && typeof bindIdentity==='function',checkoutReady:isSandboxOrigin && typeof startTestCheckout==='function'})));
  const policy = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'";
  const identityOnly = isProductionOrigin && auth.href === 'https://ep-ancient-fog-bg5vp81z.neonauth.c-9.eu-central-1.aws.neon.tech/neondb/auth' && env.COMMERCIAL_GOOGLE_SESSION_ONLY_ENABLED === 'true' && env.COMMERCIAL_PRODUCTION_IDENTITY_ENABLED !== 'true' && env.COMMERCIAL_GOOGLE_AUTH_ENABLED !== 'true';
  const googleEnabled = (isSandboxOrigin && typeof bindIdentity === 'function') || (isProductionOrigin && (identityOnly || (env.COMMERCIAL_GOOGLE_AUTH_ENABLED === 'true' && typeof productionBind === 'function')));
  const accountHtml = googleEnabled ? html.toString('utf8').replace('<html lang="ru">', '<html lang="ru" data-google-auth="enabled">') : html;
  let requestManualOrder;
  if (isProductionOrigin && env.COMMERCIAL_MANUAL_ORDER_PROBE_ENABLED==='true' && env.COMMERCIAL_MANUAL_ORDERS_ENABLED!=='true') {
    try {
      const ready=await probeProductionManualOrders(env,auth.href,database);
      console.info(JSON.stringify({event:'manual_order_connection_probe',ready}));
    } catch {
      console.warn(JSON.stringify({event:'manual_order_connection_probe',ready:false}));
    }
  }
  if (isProductionOrigin && !identityOnly && googleEnabled && typeof productionBind === 'function') {
    try {
      requestManualOrder = await installProductionManualOrders(env,server,auth.href,database);
    } catch {
      console.warn('Production manual orders startup: blocked');
    }
  }
  const manualOrdersEnabled = typeof requestManualOrder === 'function';
  let renderedAccount = identityOnly ? accountHtml.toString('utf8').replace('data-google-auth="enabled"','data-google-auth="enabled" data-identity-only="enabled"') : accountHtml;
  if (manualOrdersEnabled) renderedAccount = renderedAccount.toString('utf8').replace('data-google-auth="enabled"','data-google-auth="enabled" data-manual-orders="enabled"');
  const assets = new Map([
    ['/account', { body: renderedAccount, headers: { ...privateHeaders, 'content-type': 'text/html; charset=utf-8',
      'content-security-policy': policy } }],
    ['/account.js', { body: script, headers: { ...privateHeaders, 'content-type': 'text/javascript; charset=utf-8' } }]
  ]);
  assets.set('/account/server/account-v1.css', {body:await readFile(new URL('../account/account-v1.css', import.meta.url)),headers:{...privateHeaders,'content-type':'text/css; charset=utf-8'}});
  // Explicit static allowlist; never serve repository directories or private account data.
  if (isProductionOrigin) for(const file of ['personal-proof-ui.mjs','personal-tonconnect-manifest.json']) assets.set('/account/wallet/personal/'+file,{body:await readFile(new URL('../settlement-wallet/'+file,import.meta.url)),headers:{...privateHeaders,'content-type':file.endsWith('.json')?'application/json; charset=utf-8':'text/javascript; charset=utf-8'}});
  const walletFiles = ['index.html','preview.css','preview-ui.mjs','tron-owner-ui.mjs','address-preview.mjs','balance.mjs','tokens.mjs','history.mjs','transfers.mjs','ton-preview.mjs','ethereum-connect.mjs','tron-connect.mjs','tron-signing.mjs','tron-sign-page.mjs','ton-connect.mjs','usdt-transfer.mjs','usdt-payment-ui.mjs','tonconnect-manifest.json'];
  for (const file of walletFiles) {
    let body = await readFile(new URL('../wallet/'+file, import.meta.url));
    const htmlFile = file === 'index.html';
    if (htmlFile) body = body.toString('utf8').replace('href="../"','href="/account"').replace('href="https://crypto-project-2026.onrender.com/account"','href="/account"').replace('Войти в единый аккаунт','Личный кабинет и выход').replace('Google — после включения в основной среде. Публичные данные доступны без входа.','Сессия проверена сервером при открытии страницы. Только публичные данные.');
    assets.set('/account/wallet/'+(htmlFile?'':file), {body,headers:{...privateHeaders,'content-type':htmlFile?'text/html; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':file.endsWith('.json')?'application/json; charset=utf-8':'text/javascript; charset=utf-8',...(htmlFile?{'content-security-policy':"default-src 'none'; script-src 'self' https://unpkg.com; style-src 'self' 'unsafe-inline'; connect-src 'self' https://crypto-project-2026.onrender.com https://node.shadownet.etherlink.com https://tonapi.io https://toncenter.com https://bridge.tonapi.io https://config.ton.org https://raw.githubusercontent.com; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"}:{})}});
  }
  // Public signing-only document: same-origin code exchange only; no session or registry mutation.
  if (isProductionOrigin) assets.set('/account/wallet/tron-sign.html', {
    body: await readFile(new URL('../wallet/tron-sign.html', import.meta.url)),
    headers: {...privateHeaders,'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"}
  });
  for (const file of ['etherlink-shadownet.mjs','bounded-json.mjs']) assets.set('/account/server/'+file,{body:await readFile(new URL('./'+file,import.meta.url)),headers:{...privateHeaders,'content-type':'text/javascript; charset=utf-8'}});
  // WalletConnect is optional; a missing bundle must not disable the account.
  const wcProjectId = (env.WALLETCONNECT_PROJECT_ID || '').trim();
  if (isProductionOrigin && /^[a-f0-9]{32}$/i.test(wcProjectId)) {
    try {
      const bundle = await readFile(new URL('../dist/walletconnect-bundle.mjs', import.meta.url));
      const doc = assets.get('/account/wallet/');
      doc.body = doc.body.replace('<html lang="ru">', '<html lang="ru" data-walletconnect-project-id="'+wcProjectId+'">');
      const extra = WALLETCONNECT_CONNECT_SOURCES;
      doc.headers['content-security-policy'] = doc.headers['content-security-policy'].replace('; form-action', extra+'; form-action');
      doc.body = doc.body.replace('; base-uri', extra+'; base-uri');
      assets.set('/account/wallet/walletconnect-bundle.mjs', {body:bundle,headers:{...privateHeaders,'content-type':'text/javascript; charset=utf-8'}});
    } catch { console.warn('WalletConnect bundle unavailable'); }
  }
  // Versioned public assets share the same explicit allowlist; protected HTML stays unaliased.
  try {
    const tonQr = await readFile(new URL('../dist/ton-qr.mjs', import.meta.url));
    assets.set('/account/wallet/ton-qr.mjs',{body:tonQr,headers:{...privateHeaders,'content-type':'text/javascript; charset=utf-8'}});
    const usdQr = await readFile(new URL('../dist/usd-qr.mjs', import.meta.url));
    assets.set('/account/wallet/usd-qr.mjs',{body:usdQr,headers:{...privateHeaders,'content-type':'text/javascript; charset=utf-8'}});
  } catch { console.warn('TON QR bundle unavailable'); }
  let wallet2026BitcoinProof = null;

  if (origin.origin === "https://crypto-project-2026.onrender.com" &&
      env.WALLET2026_BTC_PROOF_ENABLED === "true") {
    try {
      const btcBundle = await readFile(new URL("../dist/metamask-btc-bundle.mjs", import.meta.url));
      const btcUi = await readFile(new URL("../wallet/btc2026-proof-ui.mjs", import.meta.url));

      assets.set("/account/wallet/metamask-btc-bundle.mjs", {
        body: btcBundle,
        headers: {...privateHeaders, "content-type": "text/javascript; charset=utf-8"}
      });

      assets.set("/account/wallet/btc2026-proof-ui.mjs", {
        body: btcUi,
        headers: {...privateHeaders, "content-type": "text/javascript; charset=utf-8"}
      });

      wallet2026BitcoinProof = createWallet2026BitcoinProof({
        configuredAddress: env.WALLET2026_BTC_PROOF_ADDRESS?.trim(),
        db
      });
    } catch {
      console.warn("Wallet2026 BTC Proof unavailable");
    }
  }

  // Optional Wallet2026-only payment UI. Failure cannot disable saved ownership proof.
  let wallet2026BitcoinTransferEnabled = false;
  if (wallet2026BitcoinProof) {
    try {
      const paymentUi = await readFile(new URL("../wallet/btc2026-payment-ui.mjs", import.meta.url));
      const paymentCore = await readFile(new URL("../settlement-wallet/personal-btc-transfer.mjs", import.meta.url));
      const headers = {...privateHeaders, "content-type": "text/javascript; charset=utf-8"};
      assets.set("/account/wallet/btc2026-payment-ui.mjs", {body: paymentUi, headers});
      assets.set("/account/settlement-wallet/personal-btc-transfer.mjs", {body: paymentCore, headers});
      wallet2026BitcoinTransferEnabled = env.WALLET2026_BTC_TRANSFER_ENABLED === "true";
    } catch { console.warn("Wallet2026 BTC payment UI unavailable"); }
  }
  const walletVersion = 'ton-v4';
  for (const [key, asset] of [...assets]) {
    if ((key.startsWith('/account/wallet/') && key !== '/account/wallet/') || key.startsWith('/account/server/')) {
      assets.set(key.replace('/account/', '/account/'+walletVersion+'/'), asset);
    }
  }
  const walletDocument = assets.get('/account/wallet/');
  walletDocument.body = walletDocument.body.replace('src="./preview-ui.mjs?v=keeper-safe-1"', 'src="/account/'+walletVersion+'/wallet/preview-ui.mjs?v=keeper-safe-1"').replace('href="./preview.css"', 'href="/account/'+walletVersion+'/wallet/preview.css"');
  return {
    origin: origin.origin,
    handle: createNeonAccount({wallet2026BitcoinProof, wallet2026BitcoinTransferEnabled,
      origin: origin.origin, assets, bindIdentity: isProductionOrigin ? productionBind : bindIdentity, startTestCheckout: isSandboxOrigin ? startTestCheckout : undefined,
      googleEnabled, identityOnly, loadFinance, loadReportFinance, usdWalletDb,
      personalWalletConnectProjectId: assets.has('/account/wallet/walletconnect-bundle.mjs') ? wcProjectId : '',
      requestManualOrder: manualOrdersEnabled ? requestManualOrder : null,
      walletRegistry: origin.origin === 'https://crypto-project-2026.onrender.com' && env.WALLET_REGISTRY_ENABLED === 'true' ? createWalletRegistry(db) : null,
      personalWalletStore: isProductionOrigin && env.PERSONAL_WALLET_PERSISTENCE_ENABLED === 'true' ? createPersonalWalletStore({withTransaction:async work=>{
        const client=await db.connect();
        try { await client.query('BEGIN'); const result=await work(client); await client.query('COMMIT'); return result; }
        catch(error){ await client.query('ROLLBACK'); throw error; }
        finally { client.release(); }
      }}) : null,
      personalAddressProofs: isProductionOrigin && env.WALLET_REGISTRY_ENABLED === 'true' ? createPersonalAddressProofs({resolveTrustedTonKey:address=>resolveTonOwnerKey(address,{allowCandidate:true})}) : null,
      tonChallenge: origin.origin === 'https://crypto-project-2026.onrender.com' && env.TON_OWNER_PROOF_ENABLED === 'true' ? createTonSessionChallenge({allowCandidate:true,resolveTrustedKey:address=>resolveTonOwnerKey(address,{allowCandidate:true})}) : null,
      tronChallenge: origin.origin === 'https://crypto-project-2026.onrender.com' && env.TRON_OWNER_PROOF_ENABLED === 'true' && (env.KEEPER_TRON_REGISTRY_V7_READY === 'true' || env.TRON_OWNER_DIAGNOSTIC_ENABLED === 'true') ? createTronSessionChallenge() : null,
      ethereumChallenge: origin.origin === 'https://crypto-project-2026.onrender.com' && env.ETHEREUM_OWNER_PROOF_ENABLED === 'true' ? createEthereumSessionChallenge({expectedAddresses:['0xb7539a824f45d5cc41b86b3ae32c183fa0de3c59','0x61a53b4908a5651e903ca8dc154bc615e821bcf3']}) : null,
      financeOwnerEmail: origin.origin === 'https://crypto-project-2026.onrender.com' ? (env.FINANCE_OWNER_EMAIL || '').trim().toLowerCase() : '',
      manualPaynet: origin.origin === 'https://crypto-project-2026.onrender.com' ? parseManualPaynet(env.FINANCE_PAYNET_MANUAL_DETAILS) : null,
      bybitBtcAddress: isProductionOrigin ? env.FINANCE_BYBIT_BTC_DEPOSIT_ADDRESS : null,
      bybitAccountReadonly: isProductionOrigin ? {
        enabled:env.FINANCE_BYBIT_READONLY_ENABLED==='true',
        apiKey:env.FINANCE_BYBIT_READONLY_API_KEY,apiSecret:env.FINANCE_BYBIT_READONLY_API_SECRET
      } : {},
      proxy: (request, path) => handleAuthProxyRequest({
        request, path, baseUrl: auth.href, cookieSecret, sameSite: 'lax'
      }),
      loadSubscription: createSubscriptionReader(db, auth.href)
    })
  };
}



