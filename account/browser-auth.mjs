// Google OAuth must start in an ordinary browser, never in a mobile wallet WebView.
// UA checks are a compatibility guard, not authentication or a security boundary.
export function isEmbeddedMobileAuth(userAgent = '', injectedWallet = false) {
  const ua = String(userAgent);
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const webview = /\bwv\b|Android[^)]*;\s*wv\)|Version\/4\.0.*Chrome\/|WebView|OKXWallet|OKEx|OKX\/|TronLink|Tonkeeper|TrustWallet|BybitWallet|MetaMaskMobile/i.test(ua);
  // iOS in-app WebViews usually omit Safari; do not block full Chrome/Firefox/Edge.
  const iosEmbedded = /iPhone|iPad|iPod/i.test(ua) && /AppleWebKit/i.test(ua) && !/Safari\/|CriOS\/|FxiOS\/|EdgiOS\//i.test(ua);
  return mobile && (webview || iosEmbedded || injectedWallet === true);
}

export function authRetryRequested(search = '') {
  const params = new URLSearchParams(search);
  return params.get('auth') === 'retry' || params.has('error');
}

// A fixed, non-secret destination only. Never accept a caller-supplied return URL.
const WALLET_RETURN_KEY = 'crypto-project.wallet-return.v1';
export function walletReturnRequested(search = '') {
  const values = new URLSearchParams(search).getAll('next');
  return values.length === 1 && values[0] === 'wallet';
}
export function accountEntryURL(origin, returnToWallet = false) {
  return new URL(returnToWallet ? '/account?next=wallet' : '/account', origin).href;
}
// Session storage is only a navigation preference, not a credential or proof of login.
// An attempted return is never automatically repeated in the same tab.
export function rememberWalletReturn(search, storage) {
  const requested = walletReturnRequested(search);
  try {
    const state = storage?.getItem(WALLET_RETURN_KEY);
    if (requested && state !== 'pending' && state !== 'attempted') storage?.setItem(WALLET_RETURN_KEY, 'pending');
    return requested || state === 'pending';
  } catch { return requested; }
}
export function resetWalletReturn(storage, pending = false) {
  try {
    if (pending) storage?.setItem(WALLET_RETURN_KEY, 'pending');
    else storage?.removeItem(WALLET_RETURN_KEY);
  } catch { /* Manual navigation remains available. */ }
}
export function takeWalletReturn(storage) {
  try {
    if (storage?.getItem(WALLET_RETURN_KEY) !== 'pending') return false;
    storage.setItem(WALLET_RETURN_KEY, 'attempted');
    return storage.getItem(WALLET_RETURN_KEY) === 'attempted';
  } catch { return false; }
}
export function verifiedGoogleSession(data) {
  const user = data?.user;
  return user?.banned !== true && user?.emailVerified === true &&
    typeof user.email === 'string' && user.email.length > 0 && user.email.length <= 254 &&
    typeof user.id === 'string' && user.id.length > 0 && user.id.length <= 255 &&
    data.session?.userId === user.id;
}
export function androidChromeIntent(origin, returnToWallet, userAgent = '') {
  if (!/Android/i.test(userAgent)) return null;
  const url = new URL(accountEntryURL(origin, returnToWallet));
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  // Only fixed account URL, no verifier, cookie or wallet signature.
  return 'intent://' + url.host + url.pathname + url.search +
    '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' +
    encodeURIComponent(url.href) + ';end';
}
