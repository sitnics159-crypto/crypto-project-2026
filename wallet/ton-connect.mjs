const status = document.getElementById('ton-connect-status');
const mount = document.getElementById('ton-connect');
const origin = location.origin;
const manifestUrl = origin + '/tonconnect-manifest.json';
const expectedNetwork = '-239';
// The live injected bridge is authoritative for transport selection, not the
// remotely fetched wallet registry (which may be stale or unavailable).
function liveKeeperBridge() {
  for (const key of ['tonkeeper', 'tonkeeperPro']) {
    try { if (typeof window[key]?.tonconnect?.connect === 'function') return {jsBridgeKey:key}; } catch {}
  }
  return null;
}
function listedKeeperBridge(wallets) {
  const candidates = wallets.filter(wallet => ['tonkeeper','tonkeeper-pro'].includes(wallet.appName) &&
    wallet.injected === true && typeof wallet.jsBridgeKey === 'string' && wallet.jsBridgeKey.length > 0);
  return candidates.find(wallet => wallet.embedded === true) || candidates[0];
}
function mobileKeeperContext() {
  return !!liveKeeperBridge() || /tonkeeper/i.test(navigator.userAgent);
}
let ui;
let verifying = false;
let persistedOwnership = false;
let cancelling = false;
let verifiedAddress = '';
let pendingPayload = null;
let pendingExpiry = 0;
function diagnostic(stage) { console.info('[TON Proof]', stage); }
const pendingKey = 'crypto-project:ton-proof-pending';
function savePending(payload, expiresAt) {
  pendingExpiry = expiresAt;
  try { sessionStorage.setItem(pendingKey, JSON.stringify({payload, expiresAt})); } catch {}
}
function clearPending() {
  pendingExpiry = 0;
  try { sessionStorage.removeItem(pendingKey); } catch {}
}
function restorePending() {
  try {
    const value = JSON.parse(sessionStorage.getItem(pendingKey) || 'null');
    if (value && /^[0-9a-f]{64}$/.test(value.payload) && Number.isSafeInteger(value.expiresAt) && value.expiresAt > Date.now()) { pendingExpiry = value.expiresAt; return value.payload; }
  } catch {}
  clearPending();
  return null;
}
let finishAttempt = () => {};
const expectedOwner = '0:eabaeadeab46e1caf633b5cab6d8f9939ff5a4055a6dcf2a0f4fe54c437c24c8';
function deadline(p, label, ms=8000) {
  let timer;
  return Promise.race([p, new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label)),ms);})]).finally(()=>clearTimeout(timer));
}

function report(message) {
  if (status && !persistedOwnership) status.textContent = message;
}
async function waitForSdk() {
  for (let i = 0; i < 50; i++) {
    if (window.TON_CONNECT_UI?.TonConnectUI) return window.TON_CONNECT_UI;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('TonConnect UI SDK did not load');
}
async function checkManifest() {
  const response = await fetch(manifestUrl,{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
  if (!response.ok) throw new Error('MANIFEST_HTTP');
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('MANIFEST_TYPE');
  const data = await response.json();
  if (data.url !== origin || !data.name || !data.iconUrl?.startsWith('https://')) throw new Error('MANIFEST_INVALID');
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
  if (response.status===409) throw new Error('ACTIVE_HANDOFF');
  if (response.status===401 || response.status===403) throw new Error('SESSION_REQUIRED');
  if (!response.ok) throw new Error('CHALLENGE_UNAVAILABLE');
  const result = await response.json();
  if (typeof result.payload !== 'string' || !/^[0-9a-f]{64}$/.test(result.payload) ||
      !Number.isSafeInteger(result.expiresAt)) throw new Error('Invalid challenge');
  savePending(result.payload, result.expiresAt * 1000);
  return result.payload;
}
async function verifyProof(wallet) {
  if (persistedOwnership || verifying || cancelling || !wallet || !pendingPayload || (pendingExpiry && pendingExpiry <= Date.now())) return;
  // The Tonkeeper transport is selected by the connection flow. The wallet's
  // self-reported device.appName is advisory metadata, not authenticated identity.
  // Older embedded clients may omit it or report a different name. Do not block
  // a nonce-bound proof on that basis: the server verifies the actual signature,
  // trusted public key, address and network before recording ownership.
  if (!['tonkeeper','tonkeeper-pro'].includes(wallet.device?.appName)) diagnostic('wallet_name_noncanonical');
  if (wallet.account?.chain !== expectedNetwork) {
    report('Подключён кошелёк другой сети. Требуется TON Mainnet.');
    return;
  }
  const item = wallet.connectItems?.tonProof;
  diagnostic(item && Object.hasOwn(item, 'proof') ? 'proof_received' : 'proof_missing');
  if (!item || !Object.hasOwn(item, 'proof')) {
    report('Кошелёк подключён, но не предоставил TON Proof. Владение не подтверждено.');
    return;
  }
  const address = wallet.account.address;
  if (typeof address !== 'string' || address.length > 128 || address === verifiedAddress || item.proof?.payload !== pendingPayload) {
    report('Подпись не соответствует текущему запросу. Отмените попытку и начните заново.');
    return;
  }
  diagnostic('payload_matched');
  verifying = true;
  report('Проверяем криптографическую подпись кошелька…');
  try {
    diagnostic('verify_request_started');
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
      signal: AbortSignal.timeout(30000)
    });
    diagnostic('verify_http_' + response.status);
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.verified !== true ||
        result.scope !== 'signature_only' || result.financialActivation !== false) {
      throw new Error('Wallet proof rejected');
    }
    verifiedAddress = address;
    // Display the actual signature only after the server has verified it.
    const receipt = document.createElement('details');
    const label = document.createElement('summary');
    label.textContent = 'Проверенная цифровая подпись TON Proof';
    const value = document.createElement('code');
    value.style.overflowWrap = 'anywhere';
    value.textContent = typeof item.proof.signature === 'string' ? item.proof.signature : 'Подпись проверена сервером';
    receipt.append(label, value);
    status.parentElement?.querySelector('[data-ton-proof-receipt]')?.remove();
    receipt.dataset.tonProofReceipt = 'verified';
    status.insertAdjacentElement('afterend', receipt);
    if(result.candidateVerified===true && result.financialAddressMatch===false){
      report('Цифровая подпись фактического TON-кошелька проверена для этой сессии: '+address+'. Платёжный адрес не изменён. Финансовое владение не подтверждено.');
      return;
    }
    if (result.persisted === true && address === expectedOwner) {
      report('Владение TON подтверждено и сохранено в PostgreSQL. Повторная подпись не требуется. Переводы не включены.');
      persistedOwnership = true;
      window.dispatchEvent(new Event('wallet-ownership-changed'));
      return;
    }
    report('Подпись TON Proof проверена. Владение адресом подтверждено для этой сессии. Переводы и финансовая активация не включены.');
  } catch {
    if (/^0:[0-9a-f]{64}$/i.test(address) && address.toLowerCase() !== expectedOwner) {
      await ui?.disconnect().catch(() => {});
      report('Подпись альтернативного кошелька не прошла проверку. Полученный публичный адрес: '+address+'. Ожидаемый адрес: '+expectedOwner+'. Проверка подписи не завершена; финансовый адрес не изменён.');
    } else {
      await ui?.disconnect().catch(() => {});
      report('Сервер не подтвердил TON Proof. Владение не зарегистрировано.');
    }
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
    ui.connector.onStatusChange(wallet => {
      diagnostic(wallet ? 'wallet_received' : 'wallet_absent');
      if (!wallet) {
        verifiedAddress = '';
        report('Кошелёк не подключён.');
        return;
      }
      void verifyProof(wallet);
    }, error => {
      if (!pendingPayload) return;
      diagnostic('sdk_error');
      const known = ['WalletNotConnectedError','WalletAlreadyConnectedError','UserRejectsError','ManifestNotFoundError','ManifestContentError','WalletWrongNetworkError','WalletNotSupportFeatureError','UnknownError'];
      const names = [error?.name, error?.constructor?.name, error?.cause?.name];
      const allowed = [...known,'WalletTransportError','WalletNotInjectedError','WalletNotFoundError','BadRequestError','UnknownAppError','UserRejectsError'];
      const code = names.find(name => allowed.includes(name)) || 'SDK_CONNECT_ERROR';
      const numeric = Number.isInteger(error?.code) ? ' (код '+error.code+')' : '';
      const detail = typeof error?.message === 'string' ? error.message.replace(/https?:\/\/\S+|[A-Za-z0-9_-]{24,}/g,'[скрыто]').slice(0,180) : '';
      if (typeof error?.message === 'string' && error.message.includes('Creating browser windows from extensions is not supported in Owl')) {
        report('Браузер Owl блокирует окно расширения. Отмените запрос, выберите способ «Официальная ссылка Tonkeeper без QR» и начните подпись.');
        return;
      }
      report('Ошибка TON Connect: '+code+numeric+(detail ? '. '+detail : '')+'. Отмените запрос перед повтором.');
      return;
    });
    // A background tab may miss the SDK status event. Re-read the SDK's authenticated
    // wallet state on return; verifyProof still checks the exact pending nonce.
    const recoverPendingProof = () => {
      if (!pendingPayload || verifying || preparing) return;
      if (pendingExpiry && pendingExpiry <= Date.now()) {
        if (preparing) return;
        preparing = true;
        const expiredPayload = pendingPayload;
        diagnostic('challenge_expired');
        // Keep the request locked until the authenticated cancellation completes.
        void (async () => {
          try {
            ui.connector.pauseConnection();
            const response = await fetch('/api/account/ton/handoff', {
              method: 'POST', credentials: 'same-origin', cache: 'no-store',
              headers: {'content-type':'application/json'},
              body: JSON.stringify({cancel:true,payload:expiredPayload}), signal: AbortSignal.timeout(5000)
            });
            diagnostic('expiry_cancel_http_' + response.status);
          } catch { diagnostic('expiry_cancel_failed'); }
          finally {
            if (pendingPayload === expiredPayload) {
              finishAttempt();
              report('Срок запроса TON Proof истёк. Создайте новый запрос.');
            }
            preparing = false;
            void refreshRemote();
          }
        })();
        return;
      }
      try {
        ui.connector.unPauseConnection();
        const wallet = ui.connector.wallet || ui.wallet;
        if (wallet?.connectItems?.tonProof?.proof?.payload === pendingPayload) void verifyProof(wallet);
      } catch { /* Never treat a transport failure as a signature. */ }
    };
    window.addEventListener('pageshow', recoverPendingProof);
    window.addEventListener('focus', recoverPendingProof);
    window.addEventListener('online', recoverPendingProof);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) recoverPendingProof(); });
    setInterval(() => { if (!document.hidden) recoverPendingProof(); }, 3000);
    const button = document.createElement('button');
    button.type = 'button';
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || /tonkeeper/i.test(navigator.userAgent);
    button.textContent = mobile ? 'Подписать напрямую на этом телефоне' : 'Подключить Tonkeeper на компьютере';
    const transport = document.createElement('label');
    const useLink = document.createElement('input');
    useLink.type = 'checkbox';
    transport.append(useLink, document.createTextNode(' Официальная ссылка Tonkeeper без QR (если браузер блокирует расширение)'));
    transport.hidden = mobile;
    let busy = false;
    let preparing = false;
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Отменить запрос TON Proof';
    cancel.hidden = true;
    const replace = document.createElement('button');
    replace.type = 'button';
    replace.textContent = 'Заменить прежний запрос и подписать здесь';
    replace.hidden = true;
    finishAttempt = () => {
      clearPending();
      pendingPayload = null;
      busy = false;
      button.disabled = persistedOwnership;
      button.hidden = persistedOwnership;
      useLink.disabled = persistedOwnership;
      if (persistedOwnership) transport.hidden = true;
      cancel.hidden = true;
      replace.hidden = true;
      remote.hidden = true;
      remote.removeAttribute('href');
      remoteExpiry = 0;
      for (const node of [...mount.children]) if (node !== button && node !== cancel && node !== remote && node !== transport && node !== replace) node.remove();
      ui.setConnectRequestParameters(null);
    };
    async function cancelAttempt(restart = false) {
      if (!busy || preparing || verifying || !pendingPayload) return false;
      const cancellingPayload = pendingPayload;
      cancelling = true;
      preparing = true;
      cancel.disabled = true;
      replace.disabled = true;
      let cancelled = false;
      try {
        const response = await fetch('/api/account/ton/handoff',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({cancel:true,payload:cancellingPayload}),signal:AbortSignal.timeout(5000)});
        if (!response.ok && response.status !== 409) throw Error('CANCEL_HTTP');
        try {
          if (ui.connected) await deadline(ui.connector.disconnect(), 'DISCONNECT_TIMEOUT');
          else ui.connector.pauseConnection();
        } catch { diagnostic('cancel_disconnect_failed'); }
        finishAttempt();
        cancelled = response.ok;
        report(response.ok ? 'Запрос отменён. Можно начать новую попытку.' : 'Прежний запрос уже недействителен. Проверяем наличие нового запроса.');
      } catch {
        report('Сервер не подтвердил отмену. Повторите отмену запроса.');
      } finally {
        cancelling = false;
        preparing = false;
        cancel.disabled = false;
        replace.disabled = false;
        if (!busy && (!restart || !cancelled)) void refreshRemote();
      }
      if (restart && cancelled) await beginAttempt();
      return cancelled;
    }
    cancel.addEventListener('click', () => cancelAttempt());
    replace.addEventListener('click', () => cancelAttempt(true));
    async function beginAttempt() {
      if (persistedOwnership || busy || verifying || refreshingRemote || (!remote.hidden && remoteExpiry>Date.now())) return;
      remote.hidden=true;remote.removeAttribute('href');
      busy = true;
      preparing = true;
      button.disabled = true;
      useLink.disabled = true;
      cancel.hidden = true;
      for (const node of [...mount.children]) if (node !== button && node !== cancel && node !== remote && node !== transport && node !== replace) node.remove();
      try {
        report('Восстанавливаем соединение…');
        await deadline(ui.connectionRestored, 'RESTORE_TIMEOUT');
        // Recover an already signed, still valid challenge before disconnecting the wallet.
        const restoredPayload = restorePending();
        const restoredWallet = ui.connector.wallet;
        if (restoredPayload && restoredWallet?.connectItems?.tonProof?.proof?.payload === restoredPayload) {
          pendingPayload = restoredPayload;
          await verifyProof(restoredWallet);
          return;
        }
        if (ui.connected) await deadline(ui.disconnect(), 'DISCONNECT_TIMEOUT');
        verifiedAddress = '';
        report('Проверяем публичный Manifest…');
        await checkManifest();
        report('Получаем одноразовый challenge от сервера…');
        if (mobile) { remote.hidden=true; remote.removeAttribute('href'); remoteExpiry=0; }
        const payload = await issueChallenge();
        pendingPayload = payload;
        ui.setConnectRequestParameters({ state: 'ready', value: { tonProof: payload } });
        report('Откройте кошелёк и подтвердите только запрос TON Proof. Не подтверждайте перевод.');
        // An injected bridge can be present even if SDK registry loading fails
        // or the wallet is listed under a new name. Do not relaunch the app.
        let direct = liveKeeperBridge();
        const wallets = direct && (mobile || !useLink.checked) ? [] : await deadline(ui.getWallets(), 'WALLET_LIST_TIMEOUT').catch(()=>[]);
        direct = direct || liveKeeperBridge();
        // In Tonkeeper's own mobile browser, use its injected JS bridge rather
        // than opening Tonkeeper again via a remote link. Desktop users can
        // still explicitly select the existing remote handoff.
        const keeper = mobile || !useLink.checked ? (direct || listedKeeperBridge(wallets)) : undefined;
        if (keeper) {
          diagnostic(mobile ? 'mobile_injected_connect' : 'desktop_injected_connect');
          report(mobile ? 'Подтвердите TON Proof прямо во встроенном браузере Tonkeeper.' : 'Подтвердите TON Proof в расширении Tonkeeper на компьютере.');
          // The SDK injected connect is event-driven; resume before the request.
          ui.connector.unPauseConnection();
          ui.connector.connect({jsBridgeKey:keeper.jsBridgeKey},{tonProof:payload});
          void verifyProof(ui.connector.wallet);
          return;
        }
        if (mobile && mobileKeeperContext()) throw new Error('EMBEDDED_BRIDGE_UNAVAILABLE');
        if (!mobile && !useLink.checked) throw new Error('DESKTOP_KEEPER_NOT_FOUND');
        diagnostic('remote_connect');
        {
          const path = '/ton-connect';
          const keeper = wallets.find(wallet => wallet.appName === 'tonkeeper' && typeof wallet.universalLink === 'string' && typeof wallet.bridgeUrl === 'string');
          const source = keeper ? { universalLink: keeper.universalLink, bridgeUrl: keeper.bridgeUrl } : { universalLink: 'https://app.tonkeeper.com' + path, bridgeUrl: 'https://bridge.tonapi.io/bridge' };
          if (source.universalLink !== 'https://app.tonkeeper.com/ton-connect' || source.bridgeUrl !== 'https://bridge.tonapi.io/bridge') throw new Error('Invalid Keeper handoff');
          const link = ui.connector.connect(source, { tonProof: payload });
          ui.connector.unPauseConnection();
          const url = new URL(link);
          if (url.origin !== 'https://app.tonkeeper.com' || url.pathname !== path || !url.searchParams.has('r') || !url.searchParams.has('id')) throw new Error('Invalid Keeper handoff');
          const handoff = document.createElement('a');
          handoff.href = mobile ? 'tonkeeper-tc://' + url.search : url.href;
          handoff.textContent = mobile ? 'Подписать TON Proof в приложении Tonkeeper' : 'Открыть официальный Tonkeeper и подписать TON Proof без QR';
          handoff.target = mobile ? '_self' : '_blank';
          handoff.rel = 'noopener noreferrer';
          handoff.addEventListener('click', event => {
            diagnostic('handoff_clicked');
            try { ui.connector.unPauseConnection(); } catch {}
            if (pendingPayload !== payload || pendingExpiry <= Date.now()) { event.preventDefault(); recoverPendingProof(); }
          });
          handoff.referrerPolicy = 'no-referrer';
          mount.append(handoff);
          {
            try{
              const shared=await fetch('/api/account/ton/handoff',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({link:url.href}),signal:AbortSignal.timeout(8000)});
              if(!shared.ok)throw Error('HANDOFF_HTTP_'+shared.status);
              report('Запрос доступен в мобильном кабинете владельца.');
            }catch{handoff.dataset.delivery='failed';}
          }
          const field = document.createElement('textarea');
          field.readOnly = true;
          field.rows = 3;
          field.style.width = '100%';
          field.setAttribute('aria-label','Одноразовая ссылка TON Proof');
          field.value = url.href;
          const copy = document.createElement('button');
          copy.type = 'button';
          copy.textContent = 'Скопировать запрос TON Proof';
          copy.addEventListener('click',async()=>{
            if(pendingPayload!==payload||verifying||pendingExpiry<=Date.now()){recoverPendingProof();return;}
            try{await navigator.clipboard.writeText(field.value);report('Запрос скопирован. Откройте его на телефоне, оставив компьютерную страницу открытой.');}
            catch{field.focus();field.select();report('Ссылка выделена. Скопируйте её вручную.');}
          });
          mount.append(field,copy);
          
          if (mobile) {
            const native = document.createElement('a');
            native.href = url.href;
            native.addEventListener('click', () => { try { ui.connector.unPauseConnection(); } catch {} });
            native.textContent = 'Открыть официальную HTTPS-ссылку (резервный способ)';
            native.addEventListener('click', event => {
              if (pendingPayload !== payload || pendingExpiry <= Date.now()) { event.preventDefault(); recoverPendingProof(); }
            });
            mount.append(native);
          }
          if (pendingPayload !== payload || verifying) return;
          if(handoff.dataset.delivery==='failed'){report('Ссылка готова. Автоматическая передача на телефон не подтверждена; откройте официальную ссылку вручную.');return;}
          report(mobile ? 'Откройте приложение Tonkeeper по прямой ссылке. Не создавайте повторный запрос. HTTPS-ссылка — только резервный способ.' : 'Откройте официальную ссылку Tonkeeper. Подтвердите только TON Proof, оставив эту страницу открытой.');
        }
      } catch (error) {
        const code = ['EMBEDDED_BRIDGE_UNAVAILABLE','DESKTOP_KEEPER_NOT_FOUND','INJECTED_CONNECT_TIMEOUT','RESTORE_TIMEOUT','DISCONNECT_TIMEOUT','SESSION_REQUIRED','CHALLENGE_UNAVAILABLE','Invalid challenge','Invalid Keeper handoff','MANIFEST_HTTP','MANIFEST_TYPE','MANIFEST_INVALID'].includes(error?.message) ? error.message : 'CONNECT_FAILED';
        // Revoke an unstarted local challenge rather than leaving a stale request.
        const failedPayload = pendingPayload;
        pendingPayload = null;
        if (failedPayload) {
          try { await fetch('/api/account/ton/handoff',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({cancel:true,payload:failedPayload}),signal:AbortSignal.timeout(5000)}); } catch {}
        }
        try { if (ui.connected) await deadline(ui.connector.disconnect(), 'DISCONNECT_TIMEOUT'); else ui.connector.pauseConnection(); } catch {}
        report(error?.message==='ACTIVE_HANDOFF'?'Уже существует действующий запрос TON Proof. Восстанавливаем ссылку.':code === 'EMBEDDED_BRIDGE_UNAVAILABLE' ? 'Встроенный браузер Tonkeeper не предоставил JS-мост. Повторное открытие приложения заблокировано. Откройте кабинет в обычном Chrome или обновите Tonkeeper.' : code === 'DESKTOP_KEEPER_NOT_FOUND' ? 'Расширение Tonkeeper не обнаружено в этом браузере. Откройте кабинет в браузере, где оно установлено и включено.' : code === 'SESSION_REQUIRED' ? 'Сессия кабинета недоступна. Обновите страницу и войдите в аккаунт владельца.' : code === 'CHALLENGE_UNAVAILABLE' ? 'Сервер временно не выдал запрос TON Proof. Обновите статус реестра перед повтором.' : 'Не удалось начать проверку TON Proof. Код: '+code+'.');
        finishAttempt();
      } finally {
        preparing = false;
        if (busy) cancel.hidden = false; else void refreshRemote();
      }
    }
    button.addEventListener('click', beginAttempt);
    const remote = document.createElement('a');
    remote.hidden = true;
    remote.textContent = 'Открыть действующий запрос TON Proof (оставьте исходную вкладку открытой)';
    remote.target = mobile ? '_self' : '_blank';
    remote.rel = 'noopener noreferrer';
    remote.referrerPolicy = 'no-referrer';
    let remoteExpiry=0, refreshingRemote=false;
    async function refreshRemote(){
      if(persistedOwnership||busy||preparing||refreshingRemote)return;
      refreshingRemote=true;
      button.disabled=true;
      try{
        const response=await fetch('/api/account/ton/handoff',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(8000)});
        if(!response.ok)throw Error('handoff unavailable');
        const data=await response.json();
        if(typeof data.link!=='string'||!Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now())throw Error('no active handoff');
        const link=new URL(data.link);
        if(link.origin!=='https://app.tonkeeper.com'||link.pathname!=='/ton-connect')throw Error('invalid handoff');
        const request=JSON.parse(link.searchParams.get('r')||'null');
        const nonce=request?.items?.find(item=>item.name==='ton_proof')?.payload;
        if(!/^[0-9a-f]{64}$/.test(nonce??'')||request.manifestUrl!==manifestUrl)throw Error('invalid handoff request');
        // The owner may cancel a recovered handoff on this device, even
        // if it was created in a different independently authenticated session.
        const local = mobile && (mobileKeeperContext() || !!listedKeeperBridge(await deadline(ui.getWallets(),'WALLET_LIST_TIMEOUT').catch(()=>[])));
        remote.href=mobile ? 'tonkeeper-tc://'+link.search : link.href;
        remoteExpiry=data.expiresAt;remote.hidden=local;replace.hidden=!local;
        busy=true;button.disabled=true;useLink.disabled=true;cancel.hidden=false;
        pendingPayload=nonce;
        savePending(nonce,data.expiresAt);
        report(local ? 'Найден прежний запрос. Подпишите здесь: заменим только этот запрос и используем встроенный кошелёк без повторного открытия приложения.' : 'Найден действующий запрос TON Proof. Подтвердите его в кошельке; оставьте исходную вкладку открытой.');
        recoverPendingProof();
      }catch{remote.hidden=true;remote.removeAttribute('href');remoteExpiry=0;if(!busy&&!preparing)button.disabled=false;}
      finally{refreshingRemote=false;}
    }
    remote.addEventListener('click',event=>{if(remote.hidden||remoteExpiry<=Date.now()){event.preventDefault();void refreshRemote();}});
    mount.replaceChildren(transport,button,cancel,remote,replace);
    {void refreshRemote();setInterval(()=>{if(!document.hidden)void refreshRemote();},5000);window.addEventListener('focus',()=>void refreshRemote());document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshRemote();});}
    pendingPayload = restorePending();
    if (pendingPayload) {
      busy = true;
      button.disabled = true;
      useLink.disabled = true;
      cancel.hidden = false;
      report('Восстанавливаем ранее запрошенную подпись TON Proof…');
      void deadline(ui.connectionRestored, 'RESTORE_TIMEOUT').then(() => { recoverPendingProof(); if (pendingPayload && !verifying && !ui.connector.wallet) { report('Ожидаем ответ Tonkeeper. Если кошелёк не открылся, отмените запрос и повторите подключение.'); } }).catch(() => {
        report('Не удалось восстановить соединение. Отмените запрос перед повтором.');
      });
    } else {
      report('Готово к безопасному подключению TON-кошелька. Подпись будет запрошена только после нажатия кнопки.');
    }
  } catch {
    report('Модуль подключения TON недоступен. Проверка баланса остаётся в режиме просмотра.');
  }
}
void start();
