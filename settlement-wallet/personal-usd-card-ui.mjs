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

export function bindUsdCardControls(doc, check = checkUsdCardAction) {
  const status = doc.getElementById('usd-card-finance-status');
  if (status) {
    const buttons = Object.keys(actions).map(id => doc.getElementById(id)).filter(Boolean);
    let busy = false;
    for (const button of buttons) button.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      for (const item of buttons) item.disabled = true;
      status.textContent = 'Проверяем доступность через USD API…';
      try {
        status.textContent = await check(button.id);
      } catch {
        status.textContent = 'Не удалось проверить статус USD. Денежная операция не выполнялась.';
      } finally {
        busy = false;
        for (const item of buttons) item.disabled = false;
      }
    });
  }
}

if (typeof document !== 'undefined') bindUsdCardControls(document);
