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
export async function checkUsdCardAction(actionId, fetchImpl = fetch) {
  const action = Object.hasOwn(actions, actionId) ? actions[actionId] : null;
  if (!action) throw new Error('Unknown USD action');
  try {
    const response = await fetchImpl(endpoint, {
      method: 'GET', credentials: 'same-origin', cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    if (response.status === 401 || response.status === 403) {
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
}

if (typeof document !== 'undefined') {
  const status = document.getElementById('usd-card-finance-status');
  if (status) {
    const buttons = Object.keys(actions).map(id => document.getElementById(id)).filter(Boolean);
    let busy = false;
    for (const button of buttons) button.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      for (const item of buttons) item.disabled = true;
      status.textContent = 'Проверяем доступность через USD API…';
      try {
        status.textContent = await checkUsdCardAction(button.id);
      } finally {
        busy = false;
        for (const item of buttons) item.disabled = false;
      }
    });
  }
}
