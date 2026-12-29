// Server-side only. A validated hosted checkout is not settlement evidence.
// Call only with an authenticated owner's intent and a response read directly
// from the approved live processor; never pass browser-supplied provider fields.
function reject() { throw new Error('usd_qr_unavailable'); }
const validID = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v);
const validMinor = v => Number.isSafeInteger(v) && v > 0 && v <= 100000000;
function exactHttps(raw) {
  if (typeof raw !== 'string' || raw.length > 2048 || /[\x00-\x20\\]/.test(raw)) reject();
  let parsed;
  try { parsed = new URL(raw); } catch { reject(); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.hash || parsed.port) reject();
  return parsed;
}
export async function createUsdFundingQr({intent, checkout, authorization, now=Date.now(), renderQr} = {}) {
  if (authorization?.environment !== 'production' || authorization?.walletFundingApproved !== true ||
      authorization?.settlementCurrency !== 'USD' || !validID(authorization?.settlementAccountId) ||
      !validID(authorization?.providerId) || !Array.isArray(authorization?.checkoutOrigins) ||
      authorization.checkoutOrigins.length === 0 || !Number.isSafeInteger(now)) reject();
  if (!validID(intent?.id) || !validID(intent?.ownerId) || !validMinor(intent?.amountMinor) ||
      intent.currency !== 'USD' || intent.ownerId !== authorization.ownerId) reject();
  if (!validID(checkout?.id) || checkout.providerId !== authorization.providerId ||
      checkout.settlementAccountId !== authorization.settlementAccountId ||
      checkout.intentId !== intent.id || checkout.ownerId !== intent.ownerId ||
      checkout.amountMinor !== intent.amountMinor || checkout.currency !== 'USD' ||
      checkout.status !== 'awaiting_payment' || checkout.environment !== 'production' ||
      !Number.isSafeInteger(checkout.expiresAt) || checkout.expiresAt <= now ||
      checkout.expiresAt > now + 15 * 60 * 1000) reject();
  const target = exactHttps(checkout.url);
  const allowed = authorization.checkoutOrigins.map(origin => {
    const parsed = exactHttps(origin);
    if (origin !== parsed.origin) reject();
    return parsed.origin;
  });
  if (!allowed.includes(target.origin)) reject();
  if (target.pathname === '/' && !target.search) reject();
  // The QR carries only the provider's exact session URL (no card details).
  const encode = renderQr ?? (async link => {
    const {default: QRCode} = await import('qrcode');
    return QRCode.toDataURL(link, {width:320, margin:4, errorCorrectionLevel:'M'});
  });
  const qrDataUrl = await encode(checkout.url);
  if (typeof qrDataUrl !== 'string' || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(qrDataUrl)) reject();
  return Object.freeze({currency:'USD', amountMinor:intent.amountMinor, intentId:intent.id,
    checkoutId:checkout.id, expiresAt:checkout.expiresAt, checkoutUrl:checkout.url, qrDataUrl,
    status:'awaiting_payment', settled:false, contributesToBalance:false});
}
