import QRCode from 'qrcode';
import { createAuthClient } from '@neon/auth';
import { isEmbeddedMobileAuth, authRetryRequested, accountEntryURL, rememberWalletReturn, resetWalletReturn, takeWalletReturn, verifiedGoogleSession, androidChromeIntent } from './browser-auth.mjs';
import { manualOrderAvailability } from './manual-order-availability.mjs';

const auth = createAuthClient(location.origin + '/api/auth');
const google = document.querySelector('#google-signin');
const googleOnly = document.documentElement.dataset.googleAuth === 'enabled';
const mobileAuthBlocked = googleOnly && isEmbeddedMobileAuth(navigator.userAgent, Boolean(window.okxwallet || window.tronLink || window.tron?.isTronLink || window.bybitWallet || window.tonkeeper || window.ethereum?.isTrust));
const browserHelp = document.querySelector('#external-browser-help');
const browserLink = document.querySelector('#external-browser-url');
const copyBrowserLink = document.querySelector('#copy-external-browser-url');
let returnStorage;
try { returnStorage = window.sessionStorage; } catch { /* Use the explicit wallet link. */ }
const returnToWallet = googleOnly && rememberWalletReturn(location.search, returnStorage);
browserLink.value = accountEntryURL(location.origin, returnToWallet);
browserHelp.hidden = !mobileAuthBlocked;
const openChrome = document.querySelector('#open-external-chrome');
const chromeIntent = androidChromeIntent(location.origin, returnToWallet, navigator.userAgent);
if (chromeIntent && mobileAuthBlocked) {
  openChrome.href = chromeIntent;
  openChrome.hidden = false;
}
function resumeWallet() {
  if (returnToWallet && !mobileAuthBlocked && takeWalletReturn(returnStorage)) {
    location.replace(location.origin + '/account/wallet/');
    return true;
  }
  return false;
}
copyBrowserLink.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(browserLink.value); copyBrowserLink.textContent = 'Ссылка скопирована'; }
  catch { browserLink.focus(); browserLink.select(); copyBrowserLink.textContent = 'Скопируйте выделенную ссылку'; }
});
const loginPrompt = () => mobileAuthBlocked
  ? 'Войдите через Google в Chrome, не во встроенном браузере кошелька.'
  : googleOnly && authRetryRequested(location.search)
    ? 'Вход не завершён. Начните новый вход через Google в том же обычном браузере.'
    : returnToWallet ? 'Войдите через Google, чтобы открыть кошелёк.' : 'Войдите или создайте аккаунт.';
const identityOnly = document.documentElement.dataset.identityOnly === 'enabled';
const manualOrdersEnabled = document.documentElement.dataset.manualOrders === 'enabled';
const credentials = document.querySelector('#credentials');
const verification = document.querySelector('#verification');
const signup = document.querySelector('#signup');
const signout = document.querySelector('#signout');
const status = document.querySelector('#status');
const profile = document.querySelector('#account-profile');
const profileName = document.querySelector('#profile-name');
const profileEmail = document.querySelector('#profile-email');
const sessionWallet = document.querySelector('#session-wallet');
const financePanel = document.querySelector('#finance-panel');
let financeGeneration = 0;
let financePolling = false;
function clearFinance() {
  financeGeneration++;
  financePanel.hidden = true;
  document.querySelector('#finance-manual-paynet').hidden = true;
  document.querySelector('#finance-bank-details').textContent = '';
  for (const id of ['status','revenue','investments','ethereum','ton','paynet','card','notifications','report-unpaid','report-gross','report-costs','report-net','report-split','report-status']) document.querySelector('#finance-'+id).textContent = '';
}
async function refreshFinance() {
  const generation = ++financeGeneration;
  try {
    const response = await fetch('/api/account/finance',{cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error();
    const data = await response.json();
    if (generation !== financeGeneration) return;
    if (data.mode !== 'read_only' || data.coverage !== 'unverified' || data.revenue !== null || data.investments !== null) throw Error();
    const labels = {recipient_not_verified:'Владение адресом получения ещё не подтверждено сервером',reconciliation_not_connected:'Автоматическая сверка поступлений USDT TON не активирована',not_connected:'Не подключено',not_verified:'Доставка не подтверждена',manual_transfer_only:'Личный Paynet: ручные переводы по реквизитам; сверка по выписке; коммерческий шлюз на паузе'};
    const set = (id,value) => { document.querySelector('#finance-'+id).textContent=value; };
    set('status','Подтверждённых данных о реальных поступлениях пока нет. Это не означает нулевой баланс.');
    set('revenue','Нет подтверждённых данных'); set('investments','Нет подтверждённых данных');
    if(data.ledger?.status==='available'&&Array.isArray(data.ledger.totals)&&data.ledger.totals.length<=28){
      const sums=new Map();const personal=new Map();const units={ETH:18,USDT:6,EUR:2,MDL:2,GBP:2,USD:2};
      const purposes={revenue:'Выручка',investment:'Инвестиции',sponsorship:'Спонсорские средства',unclassified:'Назначение не установлено'};
      for(const row of data.ledger.totals){
        if(!Object.hasOwn(purposes,row.purpose)||!Object.hasOwn(units,row.currency)||row.decimals!==units[row.currency]||typeof row.amountAtomic!=='string'||!/^[1-9][0-9]{0,54}$/.test(row.amountAtomic))throw Error();
        if(row.channel==='paynet_bank'){personal.set(row.currency,(personal.get(row.currency)||0n)+BigInt(row.amountAtomic));continue;}
        const key=row.purpose+':'+row.currency;sums.set(key,(sums.get(key)||0n)+BigInt(row.amountAtomic));
      }
      const lines=[];
      if(personal.size)lines.push('Личный Paynet (отдельный учёт): '+Array.from(personal,([currency,n])=>{const raw=n.toString().padStart(3,'0');return raw.slice(0,-2)+'.'+raw.slice(-2)+' '+currency;}).join('; '));
      for(const [purpose,label] of Object.entries(purposes)){
        const entries=[];
        for(const [key,n] of sums){const [p,currency]=key.split(':');if(p!==purpose)continue;const d=units[currency],raw=n.toString().padStart(d+1,'0');entries.push(raw.slice(0,-d)+'.'+raw.slice(-d)+' '+currency);}
        if(entries.length){lines.push(label+': '+entries.join('; '));if(purpose==='revenue'||purpose==='investment')set(purpose==='revenue'?'revenue':'investments',entries.join('; '));}
      }
      set('status',lines.length?'Зарегистрированные поступления: '+lines.join(' | ')+'. Полнота сверки источников не подтверждена.':'Рабочий реестр подключён. Зарегистрированных поступлений пока нет; это не означает нулевой баланс.');
    }else if(data.ledger?.status==='unavailable')set('status','Финансовый реестр временно недоступен. Баланс неизвестен.');
    for(const key of ['report-unpaid','report-gross','report-costs','report-net','report-split'])set(key,'Нет подтверждённых данных');
    set('report-status','Сводка разовых отчётов недоступна.');
    const reports=data.reports?.summary;
    if(data.reports?.status==='available'&&reports?.currency==='USD'){
      const unsigned=value=>typeof value==='string'&&/^(0|[1-9][0-9]{0,37})$/.test(value);
      const signed=value=>typeof value==='string'&&/^-?(0|[1-9][0-9]{0,38})$/.test(value);
      const usd=value=>{const n=BigInt(value),raw=(n<0n?-n:n).toString().padStart(3,'0');return (n<0n?'-':'')+raw.slice(0,-2)+'.'+raw.slice(-2)+' USD';};
      if(['unpaidCount','settledCount','grossCents','reconciledCount','expenseCents','taxCents'].every(key=>unsigned(reports[key]))){
        set('report-unpaid',reports.unpaidCount);
        set('report-gross',reports.settledCount+' / '+usd(reports.grossCents));
        set('report-costs',usd(reports.expenseCents)+' / '+usd(reports.taxCents)+' (сверено '+reports.reconciledCount+' из '+reports.settledCount+')');
        if(signed(reports.netCents)&&unsigned(reports.ownerCents)&&unsigned(reports.projectCents)){
          set('report-net',usd(reports.netCents));
          set('report-split',usd(reports.ownerCents)+' / '+usd(reports.projectCents));
          set('report-status','Расчёт по сверенным разовым отчётам. Не выплата и не общая прибыль проекта.');
        }else set('report-status',reports.settledCount==='0'?'Зарегистрированных оплат отчётов нет.':'Чистая прибыль и доли ожидают полной сверки расходов и налогов.');
      }
    }
    for (const key of ['ethereum','ton','paynet','card']) set(key,labels[data.channels?.[key]] || 'Не проверено');
    // Ownership and payment reconciliation are independent capabilities.
    const registry = Array.isArray(data.ownership) ? data.ownership : null;
    for (const network of ['ethereum','ton']) {
      const verified = registry?.some(row => row.network === network && typeof row.address === 'string' && row.address.length > 0);
      const proof = registry === null ? 'Реестр владения недоступен' : verified ? 'Владение кошельком подтверждено' : 'Владение кошельком не подтверждено';
      set(network, proof + (network === 'ton' ? '; ' + (labels[data.channels?.ton] || 'Статус сверки неизвестен') : '; автоматический приём платежей не активирован'));
    }
    set('notifications',labels[data.notifications] || 'Не проверено');
    const details = data.manualPaynet;
    const manual = document.querySelector('#finance-manual-paynet');
    const bank = document.querySelector('#finance-bank-details');
    manual.hidden = true;
    bank.textContent = '';
    if (details && typeof details.last4 === 'string' && /^[0-9]{4}$/.test(details.last4) &&
        ['wallet','beneficiary','mdlIban','mdlBic','eurIban','eurBic'].every(key => typeof details[key] === 'string' && details[key].length <= 100)) {
      bank.textContent = 'Карта •••• '+details.last4+'; Paynet: '+details.wallet+'; Получатель: '+details.beneficiary+
        '; MDL IBAN: '+details.mdlIban+'; BIC: '+details.mdlBic+'; EUR IBAN: '+details.eurIban+'; BIC: '+details.eurBic+'.';
      manual.hidden = false;
    }
    financePanel.hidden=false;
  } catch {
    if (generation === financeGeneration) clearFinance();
  }
}
document.querySelector('#finance-refresh').addEventListener('click',()=>run(refreshFinance));
async function pollFinance() {
  if (document.hidden || profile.hidden || financePolling) return;
  financePolling = true;
  try { await refreshFinance(); } finally { financePolling = false; }
}
document.addEventListener('visibilitychange',()=>{ if (!document.hidden) void pollFinance(); });
setInterval(()=>void pollFinance(),15000);

const manualPanel = document.querySelector('#manual-order-panel');
const manualStatus = document.querySelector('#manual-order-status');
function clearProfile() {
  clearCheckoutQr();
  manualPanel.hidden=true; manualStatus.textContent='';
  clearFinance();
  sessionWallet.hidden = true;
  profile.hidden = true;
  profileName.textContent = '';
  profileEmail.textContent = '';
}
function showProfile(user) {
  clearProfile();
  if (user?.emailVerified !== true || typeof user.email !== 'string' || !user.email || user.email.length > 254) return;
  const name = typeof user.name === 'string' ? user.name.trim().slice(0, 120) : '';
  profileName.textContent = name ? 'Здравствуйте, ' + name + '!' : 'Здравствуйте!';
  profileEmail.textContent = user.email;
  profile.hidden = false;
  sessionWallet.hidden = !googleOnly;
}
const recoveryEmail = document.querySelector('#recovery-email');
const recoveryPassword = document.querySelector('#recovery-password');
const backToSignIn = document.querySelector('#back-to-signin');
const checkout = document.querySelector('#test-checkout');
const checkoutQrButton = document.querySelector('#test-checkout-qr');
const checkoutQrPanel = document.querySelector('#test-checkout-qr-panel');
const checkoutQrCanvas = document.querySelector('#test-checkout-qr-canvas');
const checkoutQrStatus = document.querySelector('#test-checkout-qr-status');
let preparedCheckoutUrl = null;
function clearCheckoutQr() {
  preparedCheckoutUrl = null;
  checkoutQrButton.hidden = true;
  checkoutQrPanel.hidden = true;
  checkoutQrCanvas.hidden = true;
  checkoutQrCanvas.getContext('2d')?.clearRect(0, 0, checkoutQrCanvas.width, checkoutQrCanvas.height);
  checkoutQrStatus.textContent = '';
}
async function prepareTestCheckout() {
  if (checkout.hidden) throw new Error('Sandbox checkout unavailable');
  if (preparedCheckoutUrl) return preparedCheckoutUrl;
  const response = await fetch('/api/account/test-checkout', {
    method: 'POST', headers: {'content-type':'application/json'},
    credentials:'same-origin', cache:'no-store', body:JSON.stringify({plan:'pro'}),
    signal:AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error();
  const result = await response.json();
  const url = new URL(result.url);
  if (result.mode !== 'test' || url.origin !== 'https://checkout.stripe.com' || url.username || url.password ||
      !/^\/(?:c\/)?pay\/cs_test_[A-Za-z0-9_]+$/.test(url.pathname)) throw new Error('Invalid sandbox checkout');
  preparedCheckoutUrl = url.href;
  return preparedCheckoutUrl;
}
const refreshPlan = document.querySelector('#refresh-plan');
const paymentMode = document.querySelector('#payment-mode');
const entitlements = document.querySelector('#entitlements');
const entitlementStatus = document.querySelector('#entitlements-status');
const featureNodes = {
  advancedAnalytics: document.querySelector('#feature-analytics'),
  professionalPdf: document.querySelector('#feature-pdf'),
  corporateReports: document.querySelector('#feature-corporate')
};
function clearEntitlements() {
  entitlements.hidden = true;
  entitlementStatus.hidden = true;
  entitlementStatus.textContent = '';
  for (const node of Object.values(featureNodes)) node.textContent = '';
}
async function refreshEntitlements() {
  clearEntitlements();
  try {
    const response = await fetch('/api/account/entitlements', {cache:'no-store', signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (data?.mode !== 'preview' || data.paidFeaturesEnabled !== false ||
        !data.features || Object.keys(data.features).length !== 3 ||
        !Object.keys(featureNodes).every(key => Object.hasOwn(data.features,key) && typeof data.features[key] === 'boolean')) throw new Error();
    for (const [key,node] of Object.entries(featureNodes)) {
      node.textContent = data.features[key] ? 'Предусмотрено тарифом' : 'Не предусмотрено тарифом';
    }
    entitlements.hidden = false;
  } catch {
    clearEntitlements();
    entitlementStatus.textContent = 'Не удалось проверить возможности тарифа. Обновите тариф.';
    entitlementStatus.hidden = false;
  }
}
let email = '';
let recoveryAddress = '';
let recoveryTimer;
let recoveryPending = false;
function cancelRecoveryRetry() {
  clearTimeout(recoveryTimer);
  recoveryPending = false;
}

function closeRecovery() {
  recoveryEmail.reset();
  recoveryEmail.elements.email.readOnly = false;
  recoveryPassword.reset();
  recoveryAddress = '';
  recoveryEmail.hidden = true;
  recoveryPassword.hidden = true;
  backToSignIn.hidden = true;
}

async function refresh({autoRetry = true} = {}) {
  clearProfile();
  email = '';
  cancelRecoveryRetry();
  clearEntitlements();
  checkout.hidden = true;
  refreshPlan.hidden = true;
  paymentMode.textContent = 'Проверяем подписку. Оплата недоступна.';
  status.textContent = 'Проверяем актуальную подписку…';
  try {
  const session = await auth.getSession();
  if (session.error) throw new Error();
  closeRecovery();
  email = session.data?.user?.email ?? '';
  credentials.hidden = googleOnly || Boolean(email);
  google.hidden = !googleOnly || Boolean(email) || mobileAuthBlocked;
  browserHelp.hidden = !mobileAuthBlocked || Boolean(email);
  signout.hidden = !email;
  verification.hidden = true;
  if (!email) {
    status.textContent = loginPrompt();
    return;
  }
  // Wallet navigation depends on a verified managed session, not a subscription read.
  if (googleOnly && verifiedGoogleSession(session.data)) {
    showProfile(session.data.user);
    if (resumeWallet()) return;
  }
  if (identityOnly) {
    if (!verifiedGoogleSession(session.data)) {
      status.textContent = 'Подтверждённая сессия недоступна.';
      return;
    }
    await refreshFinance();
    status.textContent = 'Вход выполнен. Коммерческие функции временно недоступны.';
    paymentMode.textContent = 'Режим просмотра. Подписки и оплата отключены.';
    return;
  }
  const response = await fetch('/api/account/subscription', { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  const result = await response.json();
  if (response.status === 401) {
    clearProfile();
    email = '';
    credentials.hidden = googleOnly;
    google.hidden = !googleOnly || mobileAuthBlocked;
    browserHelp.hidden = !mobileAuthBlocked;
    signout.hidden = true;
    status.textContent = 'Сессия завершена. Войдите или создайте аккаунт.';
    return;
  }
  if (response.status === 403 && result.error === 'verify_email') {
    clearProfile();
    verification.hidden = false;
    status.textContent = 'Подтвердите электронную почту, чтобы увидеть подписку.';
    return;
  }
  if (!response.ok) throw new Error();
  const names = {free:'Free', basic:'Basic', pro:'Professional', business:'Business', enterprise:'Enterprise'};
  if (!Object.hasOwn(names, result.plan)) throw new Error();
  if (!googleOnly || verifiedGoogleSession(session.data)) showProfile(session.data.user);
  await refreshFinance();
  await refreshEntitlements();
  status.textContent = 'Тариф по данным сервера: ' + names[result.plan] + (manualOrdersEnabled ? '.' : ' (тестовый режим).');
  if (manualOrdersEnabled) {
    const availability = manualOrderAvailability({enabled:manualOrdersEnabled, identityOnly, profileVisible:!profile.hidden && session.data.user?.banned !== true, plan:result.plan});
    manualPanel.hidden = availability !== 'available';
    paymentMode.textContent = availability === 'available'
      ? 'Заказ подписки доступен. Автоматическая оплата отключена.'
      : availability === 'active'
        ? 'Подписка активна. Повторный заказ недоступен до окончания срока или отдельного согласования.'
        : 'Заказ подписки недоступен.';
  }
  refreshPlan.hidden = false;
  if (result.plan === 'free' && result.testCheckout === true) {
    checkout.hidden = false;
    checkoutQrButton.hidden = false;
    paymentMode.textContent = 'Stripe Sandbox: только тестовая оплата, без реальных списаний.';
  }
  if (result.plan === 'free' && new URLSearchParams(location.search).get('checkout') === 'success') {
    status.textContent += '. Подтверждение оплаты ещё не получено. Обновите тариф.';
  }
  } catch {
    clearEntitlements();
    manualPanel.hidden = true;
    manualStatus.textContent = '';
    checkout.hidden = true;
    paymentMode.textContent = 'Проверка подписки не завершена. Оплата недоступна.';
    refreshPlan.hidden = false;
    if (googleOnly && !profile.hidden) {
      status.textContent = 'Вход выполнен. Подписка временно недоступна; кошелёк можно открыть с единой сессией.';
    } else if (googleOnly && !email) {
      google.hidden = mobileAuthBlocked;
      browserHelp.hidden = !mobileAuthBlocked;
      status.textContent = mobileAuthBlocked ? loginPrompt() : 'Не удалось проверить сессию. Повторите вход или проверку.';
    } else status.textContent = 'Подписка временно недоступна. Обновите тариф.';
    recoveryPending = true;
    // At most one automatic read retry per refresh; never retry a payment.
    if (autoRetry) recoveryTimer = setTimeout(() => {
      if (recoveryPending) run(() => refresh({autoRetry:false}));
    }, 5000);
  }
}

function run(operation) {
  const buttons = [...document.querySelectorAll('button')];
  if (buttons.some(button => button.disabled)) return;
  buttons.forEach(button => { button.disabled = true; });
  operation().catch(() => { status.textContent = 'Не удалось выполнить запрос. Проверьте данные и повторите.'; })
    .finally(() => { buttons.forEach(button => { button.disabled = false; }); });
}

google.addEventListener('click', () => run(async () => {
  if (mobileAuthBlocked) { status.textContent = loginPrompt(); return; }
  // An explicit new login may retry a previously attempted wallet return.
  if (returnToWallet) resetWalletReturn(returnStorage, true);
  const result = await auth.signIn.social({
    provider: 'google',
    callbackURL: location.origin + '/account',
    errorCallbackURL: location.origin + '/account?auth=retry'
  });
  if (result.error) { status.textContent = 'Вход не завершён. Откройте кабинет в Chrome и начните новый вход.'; return; }
}));
credentials.addEventListener('submit', event => {
  event.preventDefault();
  run(async () => {
    const address = credentials.elements.email.value.trim();
    const result = await auth.signIn.email({
      email: address, password: credentials.elements.password.value
    });
    if (result.error?.code === 'EMAIL_NOT_VERIFIED') {
      credentials.elements.password.value = '';
      email = address;
      verification.hidden = false;
      status.textContent = 'Подтвердите электронную почту, чтобы войти.';
      return;
    }
    if (result.error) throw new Error();
    credentials.reset();
    await refresh();
  });
});
signup.addEventListener('click', () => {
  if (!credentials.reportValidity()) return;
  run(async () => {
    const address = credentials.elements.email.value.trim();
    const result = await auth.signUp.email({ email: address, password: credentials.elements.password.value, name: address.split('@')[0] });
    credentials.reset();
    if (result.error) throw new Error();
    await refresh();
    if (!email) {
      email = address;
      verification.hidden = false;
      status.textContent = 'Для завершения регистрации подтвердите электронную почту.';
    }
  });
});
signout.addEventListener('click', () => run(async () => {
  clearProfile();
  resetWalletReturn(returnStorage);
  cancelRecoveryRetry();
  clearEntitlements();
  checkout.hidden = true;
  refreshPlan.hidden = true;
  paymentMode.textContent = 'Проверка подписок в тестовом режиме. Оплата недоступна.';
  const result = await auth.signOut();
  if (result.error) throw new Error();
  await refresh();
}));
document.querySelector('#send-code').addEventListener('click', () => run(async () => {
  const result = await auth.emailOtp.sendVerificationOtp({ email, type: 'email-verification' });
  if (result.error) throw new Error();
  status.textContent = 'Код отправлен.';
}));
verification.addEventListener('submit', event => {
  event.preventDefault();
  run(async () => {
    const result = await auth.emailOtp.verifyEmail({ email, otp: verification.elements.code.value });
    verification.reset();
    if (result.error) throw new Error();
    await refresh();
  });
});

document.querySelector('#recover').addEventListener('click', () => {
  recoveryEmail.elements.email.value = credentials.elements.email.value;
  credentials.elements.password.value = '';
  credentials.hidden = true;
  verification.hidden = true;
  recoveryEmail.hidden = false;
  backToSignIn.hidden = false;
  status.textContent = 'Введите почту аккаунта для восстановления пароля.';
  recoveryEmail.elements.email.focus();
});
backToSignIn.addEventListener('click', () => {
  closeRecovery();
  credentials.hidden = false;
  status.textContent = 'Войдите или создайте аккаунт.';
  credentials.elements.email.focus();
});
recoveryEmail.addEventListener('submit', event => {
  event.preventDefault();
  run(async () => {
    const address = recoveryEmail.elements.email.value.trim();
    const result = await auth.emailOtp.requestPasswordReset({ email: address });
    if (result.error) throw new Error();
    recoveryAddress = address;
    recoveryEmail.elements.email.readOnly = true;
    recoveryPassword.hidden = false;
    status.textContent = 'Если аккаунт существует, на его почту отправлен код.';
    recoveryPassword.elements.code.focus();
  });
});
recoveryPassword.addEventListener('submit', event => {
  event.preventDefault();
  run(async () => {
    const address = recoveryAddress;
    if (!address) throw new Error();
    const { code, password } = recoveryPassword.elements;
    try {
      const result = await auth.emailOtp.resetPassword({ email: address, otp: code.value, password: password.value });
      if (result.error) throw new Error();
    } catch {
      status.textContent = 'Не удалось изменить пароль. Проверьте код или запросите новый.';
      code.focus();
      return;
    } finally {
      recoveryPassword.reset();
    }
    closeRecovery();
    credentials.reset();
    credentials.elements.email.value = address;
    credentials.hidden = false;
    status.textContent = 'Пароль изменён. Войдите с новым паролем.';
    credentials.elements.password.focus();
  });
});
checkout.addEventListener('click', () => run(async () => {
  if (checkout.hidden) return;
  location.assign(await prepareTestCheckout());
}));
checkoutQrButton.addEventListener('click', () => run(async () => {
  if (checkout.hidden || checkoutQrButton.hidden) return;
  checkoutQrPanel.hidden = false;
  checkoutQrCanvas.hidden = true;
  checkoutQrStatus.textContent = 'Подготавливаем QR тестовой оплаты…';
  try {
    const url = await prepareTestCheckout();
    // Render locally: never transmit a temporary Checkout session URL to a QR service.
    await QRCode.toCanvas(checkoutQrCanvas, url, {width:224,margin:4,errorCorrectionLevel:'M'});
    checkoutQrCanvas.hidden = false;
    checkoutQrStatus.textContent = 'Только Stripe Sandbox, без реальных списаний. На телефоне отсканируйте QR либо нажмите кнопку обычной оплаты. Не публикуйте QR-код.';
  } catch {
    checkoutQrCanvas.getContext('2d')?.clearRect(0,0,checkoutQrCanvas.width,checkoutQrCanvas.height);
    checkoutQrStatus.textContent = 'QR недоступен. Попробуйте обычную кнопку тестовой оплаты.';
  }
}));
refreshPlan.addEventListener('click', () => run(refresh));
window.addEventListener('online', () => {
  if (recoveryPending) run(() => refresh({autoRetry:false}));
});
document.querySelectorAll('[data-order-plan]').forEach(button=>button.addEventListener('click',()=>run(async()=>{
 if(manualPanel.hidden)return;
 manualStatus.textContent='Оформляем заказ…';
 try {
 const plan=button.dataset.orderPlan;
 const response=await fetch('/api/account/manual-order',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({plan}),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error();
 const order=await response.json();
 if(order.plan!==plan||order.currency!=='USD'||order.amountCents!==({basic:900,pro:2900,business:9900})[plan]||!/^[a-f0-9-]{36}$/.test(order.id)||order.status!=='awaiting_payment_instructions')throw Error();
 manualStatus.textContent='Заказ '+order.id+' — '+(order.amountCents/100).toFixed(2)+' USD. Ожидайте согласования реквизитов. Оплата пока не произведена.';
 }catch{manualStatus.textContent='Не удалось оформить заказ. Оплата не произведена.';}
})));
run(refresh);
