const status = document.getElementById('ton-connect-status');
const mount = document.getElementById('ton-connect');
const origin = location.origin;
const manifestUrl = origin + '/account/ton-v4/wallet/tonconnect-manifest.json';
const expectedNetwork = '-239';
let ui;
let verifying = false;
let verifiedAddress = '';
let pendingPayload = null;
let finishAttempt = () => {};
function deadline(p, label, ms=8000) {
  let timer;
  return Promise.race([p, new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label)),ms);})]).finally(()=>clearTimeout(timer));
}

function report(message) {
  if (status) status.textContent = message;
}
async function waitForSdk() {
  for (let i = 0; i < 50; i++) {
    if (window.TON_CONNECT_UI?.TonConnectUI) return window.TON_CONNECT_UI;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('TonConnect UI SDK did not load');
}
async function issueChallenge() {
  const response = await fetch('/api/account/ton/challenge', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'content-type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error('Challenge unavailable');
  const result = await response.json();
  if (typeof result.payload !== 'string' || !/^[0-9a-f]{64}$/.test(result.payload) ||
      !Number.isSafeInteger(result.expiresAt)) throw new Error('Invalid challenge');
  return result.payload;
}
async function verifyProof(wallet) {
  if (verifying || !wallet || !pendingPayload) return;
  if (!['tonkeeper','tonkeeper-pro'].includes(wallet.device?.appName)) {
    report('Для подтверждения используйте только Tonkeeper.');
    return;
  }
  if (wallet.account?.chain !== expectedNetwork) {
    report('Подключён кошелёк другой сети. Требуется TON Mainnet.');
    return;
  }
  const item = wallet.connectItems?.tonProof;
  if (!item || !Object.hasOwn(item, 'proof')) {
    report('Кошелёк подключён, но не предоставил TON Proof. Владение не подтверждено.');
    return;
  }
  const address = wallet.account.address;
  if (typeof address !== 'string' || address.length > 128 || address === verifiedAddress || item.proof?.payload !== pendingPayload) {
    report('Подпись не соответствует текущему запросу. Отмените попытку и начните заново.');
    return;
  }
  verifying = true;
  report('Проверяем криптографическую подпись кошелька…');
  try {
    const response = await fetch('/api/account/ton/verify', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        address,
        network: wallet.account.chain,
        proof: item.proof
      }),
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.verified !== true ||
        result.scope !== 'signature_only' || result.financialActivation !== false) {
      throw new Error('Wallet proof rejected');
    }
    verifiedAddress = address;
    if (result.persisted === true) {
      report('Владение TON подтверждено и сохранено в PostgreSQL. Переводы не включены.');
      return;
    }
    report('Подпись TON Proof проверена. Владение адресом подтверждено для этой сессии. Переводы и финансовая активация не включены.');
  } catch {
    await ui?.disconnect().catch(() => {});
    report('Сервер не подтвердил TON Proof. Владение не зарегистрировано.');
  } finally {
    verifying = false;
    finishAttempt();
  }
}
async function start() {
  if (!mount || !status) return;
  try {
    const sdk = await waitForSdk();
    ui = new sdk.TonConnectUI({ manifestUrl, analytics: { enabled: false } });
    ui.setConnectionNetwork(expectedNetwork);
    window.addEventListener('securitypolicyviolation', event => {
      if (event.effectiveDirective !== 'connect-src') return;
      let blockedOrigin = 'неизвестный сервер';
      try {
        const url = new URL(event.blockedURI);
        if (['https:', 'wss:', 'http:', 'ws:'].includes(url.protocol)) blockedOrigin = url.origin;
      } catch {}
      if (['https://connect.token.im', 'https://analytics.ton.org'].includes(blockedOrigin)) return; // Unused wallet bridge remains blocked.
      report('CSP заблокировала соединение: ' + blockedOrigin + '. Передайте только этот адрес разработчику.');
    });
    ui.onStatusChange(wallet => {
      if (!wallet) {
        verifiedAddress = '';
        report('Кошелёк не подключён.');
        return;
      }
      void verifyProof(wallet);
    });
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Подключить Tonkeeper';
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    let busy = false;
    let preparing = false;
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Отменить запрос TON Proof';
    cancel.hidden = true;
    finishAttempt = () => {
      pendingPayload = null;
      busy = false;
      button.disabled = false;
      cancel.hidden = true;
      for (const node of [...mount.children]) if (node !== button && node !== cancel) node.remove();
      ui.setConnectRequestParameters(null);
    };
    cancel.addEventListener('click', async () => {
      if (!busy || preparing || verifying) return;
      cancel.disabled = true;
      pendingPayload = null;
      try {
        await deadline(ui.connector.disconnect(), 'DISCONNECT_TIMEOUT');
        finishAttempt();
        report('Запрос отменён. Можно начать новую попытку.');
      } catch {
        report('Не удалось отменить соединение. Закройте страницу перед новой попыткой.');
      } finally { cancel.disabled = false; }
    });
    button.addEventListener('click', async () => {
      if (busy || verifying) return;
      busy = true;
      preparing = true;
      button.disabled = true;
      cancel.hidden = true;
      for (const node of [...mount.children]) if (node !== button && node !== cancel) node.remove();
      try {
        report('Восстанавливаем соединение…');
        await deadline(ui.connectionRestored, 'RESTORE_TIMEOUT');
        if (ui.connected) await deadline(ui.disconnect(), 'DISCONNECT_TIMEOUT');
        verifiedAddress = '';
        report('Получаем одноразовый challenge от сервера…');
        const payload = await issueChallenge();
        pendingPayload = payload;
        ui.setConnectRequestParameters({ state: 'ready', value: { tonProof: payload } });
        report('Откройте кошелёк и подтвердите только запрос TON Proof. Не подтверждайте перевод.');
        const wallets = await deadline(ui.getWallets(), 'WALLET_LIST_TIMEOUT').catch(()=>[]);
        const desktop = wallets.find(wallet =>
          ['tonkeeper','tonkeeper-pro'].includes(wallet.appName) &&
          wallet.injected === true &&
          typeof window[wallet.jsBridgeKey]?.tonconnect?.connect === 'function' &&
          typeof wallet.jsBridgeKey === 'string' &&
          wallet.jsBridgeKey.length > 0
        );
        const injectedKey = desktop?.jsBridgeKey ?? (typeof window.tonkeeper?.tonconnect?.connect === 'function' ? 'tonkeeper' : null);
        if (injectedKey && button.dataset.forceDesktop !== 'true') {
          report('Подтвердите TON Proof в установленном Keeper. Перевод средств не требуется.');
          await deadline(Promise.resolve(ui.connector.connect({ jsBridgeKey: injectedKey }, { tonProof: payload })), 'INJECTED_CONNECT_TIMEOUT', 120000);
        } else {
          const path = '/ton-connect';
          const keeper = wallets.find(wallet => wallet.appName === 'tonkeeper' && typeof wallet.universalLink === 'string' && typeof wallet.bridgeUrl === 'string');
          const source = keeper ? { universalLink: keeper.universalLink, bridgeUrl: keeper.bridgeUrl } : { universalLink: 'https://app.tonkeeper.com' + path, bridgeUrl: 'https://bridge.tonapi.io/bridge' };
          const link = ui.connector.connect(source, { tonProof: payload });
          const url = new URL(link);
          if (url.origin !== 'https://app.tonkeeper.com' || url.pathname !== path || !url.searchParams.has('r') || !url.searchParams.has('id')) throw new Error('Invalid Keeper handoff');
          const handoff = document.createElement('a');
          handoff.href = mobile ? url.href : 'tonkeeper-tc://' + url.search;
          handoff.textContent = mobile ? 'Открыть Tonkeeper на телефоне и подписать запрос' : 'Открыть Keeper на компьютере и подписать запрос';
          mount.append(handoff);
          
          if (mobile) {
            const native = document.createElement('a');
            native.href = 'tonkeeper-tc://' + url.search;
            native.textContent = 'Открыть установленный Tonkeeper напрямую (резервный способ)';
            mount.append(native);
          } else {
            const web = document.createElement('a');
            web.href = 'tonkeeper-pro-tc://' + url.search;
            web.target = '_blank';
            web.rel = 'noopener noreferrer';
            web.textContent = 'Открыть Tonkeeper Pro (если установлен Pro)';
            mount.append(web);
          }
          report(mobile ? 'Откройте Tonkeeper по официальной HTTPS-ссылке. Если приложение не открылось, используйте резервную ссылку. Не создавайте новый запрос.' : 'Выберите установленную версию Tonkeeper. Основная ссылка запускает обычный Tonkeeper, резервная — Pro. Обе используют один запрос TON Proof, без нового QR-кода.');
        }
      } catch (error) {
        const code = ['INJECTED_CONNECT_TIMEOUT','RESTORE_TIMEOUT','DISCONNECT_TIMEOUT','Challenge unavailable','Invalid challenge','Invalid Keeper handoff'].includes(error?.message) ? error.message : 'CONNECT_FAILED';
        pendingPayload = null;
        try { await deadline(ui.connector.disconnect(), 'DISCONNECT_TIMEOUT'); } catch {}
        report('Не удалось начать проверку TON Proof. Код: '+code+'.');
        finishAttempt();
      } finally {
        preparing = false;
        if (busy) cancel.hidden = false;
      }
    });
    mount.replaceChildren(button, cancel);
    report('Готово к безопасному подключению TON-кошелька. Подпись будет запрошена только после нажатия кнопки.');
  } catch {
    report('Модуль подключения TON недоступен. Проверка баланса остаётся в режиме просмотра.');
  }
}
void start();
