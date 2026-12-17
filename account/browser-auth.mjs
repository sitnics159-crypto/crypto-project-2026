// Google OAuth must start in an ordinary browser, never in a mobile wallet WebView.
// UA checks are a compatibility guard, not authentication or a security boundary.
export function isEmbeddedMobileAuth(userAgent = '', injectedWallet = false) {
  const ua = String(userAgent);
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const webview = /\bwv\b|Android[^)]*;\s*wv\)|Version\/4\.0.*Chrome\/|WebView|OKXWallet|OKEx|OKX\/|TronLink|Tonkeeper|TrustWallet|BybitWallet/i.test(ua);
  // iOS in-app WebViews usually omit Safari; do not block full Chrome/Firefox/Edge.
  const iosEmbedded = /iPhone|iPad|iPod/i.test(ua) && /AppleWebKit/i.test(ua) && !/Safari\/|CriOS\/|FxiOS\/|EdgiOS\//i.test(ua);
  return mobile && (webview || iosEmbedded || injectedWallet === true);
}

export function authRetryRequested(search = '') {
  const params = new URLSearchParams(search);
  return params.get('auth') === 'retry' || params.has('error');
}
