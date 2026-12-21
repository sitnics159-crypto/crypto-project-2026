import {createSettlementPreview} from './preview.mjs';

const labels={
 USD:['Доллар США','Фиатный USD · приоритет'],
 TON:['Toncoin','TON Mainnet · Tonkeeper'],
 USDT:['Tether','TON Mainnet'],
 ETH:['ETH · обёрнутый токен','TON Mainnet · контракт не подтверждён'],
 BTC:['Bitcoin','Bitcoin Mainnet · резерв']
};

// Only fixed application metadata is rendered. No recipient addresses,
// personal data, provider credentials or script are inserted into the page.
export function renderPersonalWalletPage(rawSnapshots = null, proofEnabled = false){
 const view=createSettlementPreview(rawSnapshots);
 const snapshots=view.fiatExternalSnapshots.map(item=>{
   const name=item.provider==='paypal'?'PayPal Personal':'maib';
   if(item.balanceMinor===null)return '<p><strong>'+name+'</strong> — снимок не предоставлен.</p>';
   const amount=(BigInt(item.balanceMinor)/100n).toString()+'.'+(BigInt(item.balanceMinor)%100n).toString().padStart(2,'0');
   return '<p><strong>'+name+' · '+amount+' USD</strong> — данные владельца на '+item.observedAt+' (UTC), '+(item.source==='statement'?'по выписке':'по экрану аккаунта')+(item.stale?' · устарел':'')+'. Не проверено провайдером.</p>';
 }).join('');
 const proofSection=proofEnabled?`<section class="external" aria-label="Подтверждение владения"><h2>Подтверждение TON-адреса</h2><article><p>Новый адрес, отличный от Crypto Project 2026. Одна подпись TON Proof для чтения TON и USDT. Без перевода, без сохранения в реестре.</p><label for="personal-proof-address">Новый публичный TON-адрес</label><input id="personal-proof-address" maxlength="100" autocomplete="off" spellcheck="false" placeholder="Публичный адрес, не секретный ключ"><button type="button" id="personal-proof-start">Подтвердить владение</button><p id="personal-proof-status" role="status" aria-live="polite">Откройте страницу в браузере Tonkeeper. Не вводите seed-фразу или приватный ключ.</p></article></section><script type="module" src="/account/wallet/personal/personal-proof-ui.mjs"></script>`:'';
 const assets=view.assets.map(item=>{
   const [name,rail]=labels[item.asset];
   return '<article class="asset"><div class="symbol">'+item.asset+'</div><div><h2>'+name+'</h2><p>'+rail+'</p></div><div class="amount"><strong id="personal-amount-'+item.asset+'">—</strong><span id="personal-state-'+item.asset+'">'+ (item.asset === 'USD' ? 'Баланс не подтверждён' : item.asset === 'ETH' ? 'Не подключено · токен не проверен' : 'Не подключено') +'</span></div></article>';
 }).join('');
 return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>CryptoS Wallet2027 — Личный кошелёк</title><style>
 :root{color-scheme:dark;font-family:system-ui,sans-serif;background:#081226;color:#f4dfa2;--gold:#f4dfa2;--accent:#e8bd64;--muted:#d2bdad;--panel:#111c34;--line:#78623b}
 *{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 50% 0%,#281b48 0%,#10284d 35%,#081226 72%);min-height:100vh}main{max-width:760px;margin:auto;padding:24px 18px 48px}nav{border-bottom:1px solid #80623c;padding-bottom:14px}
 a{color:var(--accent);text-decoration:underline;text-underline-offset:3px}a:hover{color:#fff0bd}a:focus-visible{outline:2px solid #f9df8d;outline-offset:4px;border-radius:3px}
 header{margin:32px 0 24px}h1{font-size:clamp(26px,5vw,38px);margin:0 0 10px;color:#f8d77d;letter-spacing:-.025em}p{color:var(--muted);line-height:1.55;margin:4px 0;overflow-wrap:anywhere}h2{font-size:18px;margin:0;color:var(--gold)}strong{color:#f8d77d}
 .status{border:1px solid #987044;background:#17253e;color:#f3e0bc;padding:14px 16px;border-radius:10px}.assets{display:grid;gap:10px;margin:24px 0}.asset{display:grid;grid-template-columns:64px minmax(0,1fr) auto;align-items:center;gap:14px;padding:16px;background:var(--panel);border:1px solid var(--line);border-radius:12px;box-shadow:inset 0 1px 0 #e8bd6418,0 6px 18px #02071366}
 .asset:first-child{border-color:#ac8245;background:#1f2340}.symbol{background:#26334f;border:1px solid #876442;border-radius:12px;display:grid;place-items:center;width:54px;height:54px;font-weight:700;color:#f8d77d}.amount{text-align:right;display:grid;gap:4px;min-width:0;max-width:180px;overflow-wrap:anywhere}.amount strong{font-size:22px}.amount span{font-size:13px;color:var(--muted)}
 label{display:block;color:var(--gold);margin:8px 0 4px}input,select,button{font:inherit;background:var(--panel);color:var(--gold);border:1px solid var(--line);padding:10px;border-radius:8px;max-width:100%;min-height:44px}input,select{display:block;width:100%}button{margin:10px 0;cursor:pointer;color:#081226;background:var(--accent);font-weight:600}button:disabled{opacity:.6;cursor:wait}
 .external{border-top:1px solid var(--line);padding-top:20px;margin-top:24px}.external article{padding:14px 0;border-bottom:1px solid var(--line)}.external h3{margin:0;font-size:16px;color:var(--accent)}
 @media(max-width:420px){.amount{max-width:112px}.asset{grid-template-columns:42px minmax(0,1fr) auto;gap:8px;padding:12px}.symbol{width:38px;height:38px;font-size:12px}.amount span{font-size:11px;max-width:96px}.asset h2{font-size:16px}.asset p{font-size:13px}}
 </style></head><body><main><nav aria-label="Навигация"><a href="/account">← Аккаунт</a></nav><header><h1>CryptoS Wallet2027</h1><p>Личный кошелёк · отдельно от Crypto Project 2026</p></header><p class="status" role="status">Режим просмотра. Публичные балансы TON и USDT доступны после проверки адреса. Приём и перевод средств не активированы.</p><section class="assets" aria-label="Активы">${assets}</section><section class="external" aria-label="Личные фиатные средства"><h2>Фиатный USD</h2><article><h3>PayPal Personal → maib Visa / Mastercard</h3><p>Личный вывод через платёжного провайдера. Доступность вывода, валюта зачисления и комиссия требуют проверки в PayPal.</p><p>Пока не подтверждено. Баланс PayPal не импортируется автоматически и не включается в баланс кошелька.</p><p><a href="https://www.paypal.com/myaccount/money/" rel="noreferrer noopener" target="_blank">Открыть PayPal Wallet ↗</a> · <a href="https://www.maib.md/" rel="noreferrer noopener" target="_blank">Открыть maib ↗</a></p><p>Google — вход в наш кабинет, а не подтверждение банковской операции. Реквизиты карты вводятся только на сайте провайдера.</p></article><article><h3>Снимки внешних USD</h3>${snapshots}<p>Сведения для сверки, не текущий баланс кошелька. Не суммируются и не считаются поступлениями.</p><p><a href="https://www.paypal.com/reports/accountStatements" rel="noreferrer noopener" target="_blank">Выписки PayPal ↗</a> · Выписка maib — в личном приложении maibank.</p></article></section>${proofSection}<section class="external" aria-label="Внешние источники"><h2>Внешние источники</h2><article><h3>BTC · Bybit</h3><p>Внешний депозитный адрес. Не учитывается в балансе личного кошелька.</p></article><article><h3>Paynet</h3><p>Запасной вариант: совместимость с фиатным USD без конвертации не подтверждена.</p></article></section></main></body></html>`;
}
