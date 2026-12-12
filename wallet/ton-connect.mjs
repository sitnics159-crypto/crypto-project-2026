const status = document.getElementById('ton-connect-status');
const mount = document.getElementById('ton-connect');
const origin = location.origin;
const manifestUrl = origin + '/account/ton-v4/wallet/tonconnect-manifest.json';
const expectedNetwork = '-239';
let ui;
let verifying = false;
let verifiedAddress = '';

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
  if (verifying || !wallet) return;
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
  if (typeof address !== 'string' || address.length > 128 || address === verifiedAddress) return;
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
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    button.textContent = mobile ? 'Подключить Tonkeeper на телефоне' : 'Подключить Keeper на компьютере';
    button.addEventListener('click', async () => {
      button.disabled = true;
      mount.querySelector('a')?.remove();
      try {
        await ui.connectionRestored;
        if (ui.connected) await ui.disconnect();
        verifiedAddress = '';
        report('Получаем одноразовый challenge от сервера…');
        const payload = await issueChallenge();
        ui.setConnectRequestParameters({ state: 'ready', value: { tonProof: payload } });
        report('Откройте кошелёк и подтвердите только запрос TON Proof. Не подтверждайте перевод.');
        const wallets = await ui.getWallets();
        const desktop = wallets.find(wallet =>
          ['tonkeeper','tonkeeper-pro'].includes(wallet.appName) &&
          wallet.injected === true &&
          typeof wallet.jsBridgeKey === 'string' &&
          wallet.jsBridgeKey.length > 0
        );
        if (mobile) {
          const keeper = wallets.find(wallet => wallet.appName === 'tonkeeper' && typeof wallet.universalLink === 'string' && typeof wallet.bridgeUrl === 'string');
          if (!keeper) throw new Error('Mobile Tonkeeper unavailable');
          const link = ui.connector.connect({ universalLink: keeper.universalLink, bridgeUrl: keeper.bridgeUrl }, { tonProof: payload });
          const url = new URL(link);
          if (url.protocol !== 'https:' || url.hostname !== 'app.tonkeeper.com' || !url.searchParams.has('r') || !url.searchParams.has('id')) throw new Error('Invalid mobile handoff');
          const handoff = document.createElement('a');
          handoff.href = url.href;
          handoff.textContent = 'Открыть Tonkeeper на телефоне и подписать запрос';
          mount.append(handoff);
          report('Нажмите ссылку для открытия Tonkeeper. Подтвердите только подпись, без перевода.');
        } else if (desktop) {
          report('Подтвердите TON Proof в установленном Keeper. Перевод средств не требуется.');
          await ui.connector.connect({ jsBridgeKey: desktop.jsBridgeKey }, { tonProof: payload });
        } else {
          const link = ui.connector.connect({ universalLink: 'https://app.tonkeeper.com/pro/ton-connect', bridgeUrl: 'https://bridge.tonapi.io/bridge' }, { tonProof: payload });
          const url = new URL(link);
          if (url.origin !== 'https://app.tonkeeper.com' || url.pathname !== '/pro/ton-connect' || !url.searchParams.has('r') || !url.searchParams.has('id')) throw new Error('Invalid Keeper handoff');
          const handoff = document.createElement('a');
          handoff.href = 'tonkeeper-pro-tc://' + url.search;
          handoff.textContent = 'Открыть Keeper на компьютере и подписать запрос';
          mount.append(handoff);
          report('Нажмите ссылку для открытия Keeper. Подтвердите только подпись, без перевода.');
        }
      } catch {
        report('Не удалось начать проверку. Убедитесь, что вы вошли в аккаунт и повторите попытку.');
        ui.setConnectRequestParameters(null);
      } finally {
        button.disabled = false;
      }
    });
    mount.replaceChildren(button);
    report('Готово к безопасному подключению TON-кошелька. Подпись будет запрошена только после нажатия кнопки.');
  } catch {
    report('Модуль подключения TON недоступен. Проверка баланса остаётся в режиме просмотра.');
  }
}
void start();
