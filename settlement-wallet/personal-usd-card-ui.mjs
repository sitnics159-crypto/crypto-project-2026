const endpoint = '/api/account/wallet/personal-usd';
const actions = {
  'usd-bank-details-check': {
    key: 'bankDetails',
    unavailable: 'Банковские реквизиты не предоставлены финансовым источником.'
  },
  'usd-card-deposit-check': {
    key: 'cardFunding',
    unavailable: 'Карточное пополнение не авторизовано финансовым процессором. Средства не списаны.'
  },
  'usd-card-payout-check': {
    key: 'cardPayout',
    unavailable: 'Вывод USD на карту не авторизован финансовым процессором. Перевод не создан.'
  }
};

// The checks are intentionally read-only; no card information is collected.
export async function checkUsdCardAction(actionId, fetchImpl = fetch, timeoutMs = 15000) {
  const action = Object.hasOwn(actions, actionId) ? actions[actionId] : null;
  if (!action) throw new Error('Unknown USD action');
  const controller = new AbortController();
  let timer;
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => {
      resolve('USD API не ответил вовремя. Повторите проверку. Денежная операция не выполнялась.');
      controller.abort();
    }, timeoutMs);
  });
  const request = (async () => {
  try {
    const response = await fetchImpl(endpoint, {
      method: 'GET', credentials: 'same-origin', cache: 'no-store',
      signal: controller.signal, redirect: 'manual',
      headers: { Accept: 'application/json' }
    });
    if (response.status === 401 || response.status === 403 || response.type === 'opaqueredirect' || response.status === 302 || response.status === 303) {
      return 'Доступ к USD API не подтверждён. Войдите в личный аккаунт.';
    }
    if (!response.ok) return 'Не удалось проверить статус USD. Денежная операция не выполнялась.';
    const data = await response.json();
    const status = data?.cardProcessing;
    const expected = action.key === 'bankDetails' ? 'not_provided' : 'not_authorized';
    if (data?.currency !== 'USD' || status?.currency !== 'USD' ||
        status.mode !== 'read_only' || status.providerAuthorized !== false ||
        status.paymentExecutionEnabled !== false || status[action.key]?.status !== expected) {
      return 'Доступность финансового источника не подтверждена. Денежная операция не выполнялась.';
    }
    return action.unavailable;
  } catch {
    return 'Не удалось связаться с USD API. Денежная операция не выполнялась.';
  }
  })();
  try {
    return await Promise.race([request, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

const fundingEndpoint = endpoint + '/funding-session';
const fundingIds = ['usd-qr-deposit', 'usd-card-deposit'];
const fundingUnavailable = 'Пополнение USD ещё не авторизовано финансовым провайдером. Реквизиты карты не запрашивались, средства не списаны.';
export async function requestUsdFunding(requestId, fetchImpl = fetch, timeoutMs = 15000) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => {
      controller.abort();
      resolve({ message: 'Не удалось получить статус страницы пополнения. Повторная проверка использует тот же запрос.' });
    }, timeoutMs);
  });
  const request = (async () => {
    try {
      const response = await fetchImpl(fundingEndpoint, {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        signal: controller.signal, redirect: 'manual',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId })
      });
      if ([401, 403, 302, 303].includes(response.status) || response.type === 'opaqueredirect') {
        const result = response.status === 403 ? await response.json().catch(() => null) : null;
        return { message: result?.error === 'owner_proof_required'
          ? 'Сначала подтвердите подпись владельца USD.'
          : 'Доступ к пополнению не подтверждён. Войдите в личный аккаунт.' };
      }
      const data = await response.json();
      if (!response.ok) return { message: data?.error === 'provider_not_authorized'
        ? fundingUnavailable : 'Защищённая страница пополнения временно недоступна. Поступление USD не подтверждено.' };
      const expiresAt = Date.parse(data?.expiresAt);
      const url = new URL(data?.checkoutUrl);
      if (data?.status !== 'awaiting_customer' || data.currency !== 'USD' ||
          data.amountMinor !== 1000 || data.paymentConfirmed !== false || data.fundsCredited !== false ||
          !Number.isFinite(expiresAt) || expiresAt <= Date.now() ||
          url.protocol !== 'https:' || url.username || url.password || url.hash) throw Error('Invalid checkout');
      return { checkoutUrl: url.href, expiresAt };
    } catch {
      return { message: 'Не удалось получить защищённую страницу пополнения. Поступление USD не подтверждено.' };
    }
  })();
  try { return await Promise.race([request, timeout]); }
  finally { clearTimeout(timer); }
}

export function bindUsdCardControls(doc, check = checkUsdCardAction, {
  requestFunding = requestUsdFunding,
  makeRequestId = () => globalThis.crypto.randomUUID(),
  drawQr = async (canvas, url) => (await import('/account/wallet/usd-qr.mjs')).renderUsdQr(canvas, url),
  openCheckout = url => globalThis.location.assign(url)
} = {}) {
  const status = doc.getElementById('usd-card-finance-status');
  if (!status) return;
  const buttons = [...Object.keys(actions), ...fundingIds].map(id => doc.getElementById(id)).filter(Boolean);
  const canvas = doc.getElementById('usd-qr-canvas');
  const link = doc.getElementById('usd-funding-checkout-link');
  let busy = false, requestId, checkout;
  const clearCheckout = () => {
    checkout = null;
    if (canvas) canvas.hidden = true;
    if (link) { link.hidden = true; link.removeAttribute('href'); }
  };
  // Prevent stale session links from being reused.
  if (link) link.addEventListener('click', event => {
    if (!checkout || checkout.expiresAt <= Date.now()) {
      event.preventDefault();
      clearCheckout();
      requestId = undefined;
      status.textContent = 'Срок действия страницы пополнения истёк. Запросите новую.';
    }
  });
  for (const button of buttons) button.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    for (const item of buttons) item.disabled = true;
    const isFunding = fundingIds.includes(button.id);
    status.textContent = isFunding ? 'Запрашиваем защищённую страницу пополнения USD…' : 'Проверяем доступность через USD API…';
    try {
      if (!isFunding) {
        status.textContent = await check(button.id);
        return;
      }
      if (checkout && checkout.expiresAt <= Date.now()) {
        clearCheckout();
        requestId = undefined;
      }
      if (!checkout) {
        requestId ??= makeRequestId();
        const result = await requestFunding(requestId);
        if (!result?.checkoutUrl) {
          clearCheckout();
          status.textContent = result?.message || fundingUnavailable;
          return;
        }
        checkout = result;
      }
      if (link) { link.href = checkout.checkoutUrl; link.hidden = false; }
      status.textContent = 'Страница для пополнения 10.00 USD готова. Оплата и зачисление ещё не подтверждены.';
      if (button.id === 'usd-qr-deposit') {
        if (canvas) {
          try { await drawQr(canvas, checkout.checkoutUrl); canvas.hidden = false; }
          catch { canvas.hidden = true; status.textContent = 'QR не отображается. Откройте защищённую ссылку для пополнения USD.'; }
        }
      } else {
        if (canvas) canvas.hidden = true;
        openCheckout(checkout.checkoutUrl);
      }
    } catch {
      status.textContent = 'Не удалось выполнить запрос USD. Поступление средств не подтверждено.';
    } finally {
      busy = false;
      for (const item of buttons) item.disabled = false;
    }
  });
}

if (typeof document !== 'undefined') bindUsdCardControls(document);

export function bindIndependentUsdQr(doc) {
    const button = doc.getElementById('independent-usd-qr');
    const canvas = doc.getElementById('independent-usd-qr-canvas');
    const status = doc.getElementById('independent-usd-qr-status');

    if (!button || !canvas || !status) return;

    button.addEventListener('click', async () => {
        button.disabled = true;
        canvas.hidden = true;
        status.textContent = 'Создаём собственный USD-запрос...';

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);

        try {
            const response = await fetch(
                '/api/account/wallet/personal-usd/qr-request',
                {
                    method: 'POST',
                    credentials: 'same-origin',
                    cache: 'no-store',
                    redirect: 'error',
                    signal: controller.signal,
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        requestId: crypto.randomUUID()
                    })
                }
            );

            if (!response.ok) throw Error('USD request rejected');

            const request = await response.json();
            const qr = await import('/account/wallet/usd-qr.mjs');

            await qr.renderUsdRequestQr(canvas, request);

            canvas.hidden = false;
            status.textContent =
                'USD-запрос на 10.00 USD создан. Это не платёж. Средства не зачислены.';

        } catch {
            canvas.hidden = true;
            status.textContent = 'USD-запрос недоступен. Проверьте авторизацию владельца.';
        } finally {
            clearTimeout(timer);
            button.disabled = false;
        }
    });
}

if (typeof document !== 'undefined') {
    bindIndependentUsdQr(document);
}
