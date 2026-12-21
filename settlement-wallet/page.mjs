import {createSettlementPreview} from './preview.mjs';

const labels={
 USD:['Доллар США','Фиатный USD · приоритет'],
 USDT:['Tether','TON Mainnet'],
 ETH:['Ethereum','Ethereum Mainnet'],
 BTC:['Bitcoin','Bitcoin Mainnet · резерв']
};

// Only fixed application metadata is rendered. No recipient addresses,
// personal data, provider credentials or script are inserted into the page.
export function renderPersonalWalletPage(rawSnapshots = null){
 const view=createSettlementPreview(rawSnapshots);
 const snapshots=view.fiatExternalSnapshots.map(item=>{
   const name=item.provider==='paypal'?'PayPal Personal':'maib';
   if(item.balanceMinor===null)return '<p><strong>'+name+'</strong> — снимок не предоставлен.</p>';
   const amount=(BigInt(item.balanceMinor)/100n).toString()+'.'+(BigInt(item.balanceMinor)%100n).toString().padStart(2,'0');
   return '<p><strong>'+name+' · '+amount+' USD</strong> — данные владельца на '+item.observedAt+' (UTC), '+(item.source==='statement'?'по выписке':'по экрану аккаунта')+(item.stale?' · устарел':'')+'. Не проверено провайдером.</p>';
 }).join('');
 const assets=view.assets.map(item=>{
   const [name,rail]=labels[item.asset];
   return '<article class="asset"><div class="symbol">'+item.asset+'</div><div><h2>'+name+'</h2><p>'+rail+'</p></div><div class="amount"><strong>—</strong><span>'+ (item.asset === 'USD' ? 'Баланс не подтверждён' : 'Не подключено') +'</span></div></article>';
 }).join('');
 return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Crypto Projects 2027 — Личный кошелёк</title><style>
 :root{color-scheme:dark;font-family:system-ui,sans-serif;background:#0b1220;color:#e9edf5}*{box-sizing:border-box}body{margin:0}main{max-width:760px;margin:auto;padding:24px 18px 48px}a{color:#a8d3ff;text-decoration:none}header{margin:32px 0 24px}h1{font-size:clamp(26px,5vw,38px);margin:0 0 10px}p{color:#b7c3d5;line-height:1.5;margin:4px 0}.status{border:1px solid #43536d;background:#152034;padding:14px 16px;border-radius:10px}.assets{display:grid;gap:10px;margin:24px 0}.asset{display:grid;grid-template-columns:64px 1fr auto;align-items:center;gap:14px;padding:16px;background:#152034;border:1px solid #2a3950;border-radius:12px}.symbol{background:#283c56;border-radius:12px;display:grid;place-items:center;width:54px;height:54px;font-weight:700;color:#d7eaff}h2{font-size:18px;margin:0}.amount{text-align:right;display:grid;gap:4px}.amount strong{font-size:22px}.amount span{font-size:13px;color:#b7c3d5}.external{border-top:1px solid #2a3950;padding-top:20px;margin-top:24px}.external article{padding:14px 0;border-bottom:1px solid #2a3950}.external h3{margin:0;font-size:16px}@media(max-width:380px){.asset{grid-template-columns:48px 1fr auto;gap:8px;padding:12px}.symbol{width:42px;height:42px;font-size:12px}.amount span{font-size:11px}}
 </style></head><body><main><nav aria-label="Навигация"><a href="/account">← Аккаунт</a></nav><header><h1>Crypto Projects 2027</h1><p>Личный кошелёк · отдельно от Crypto Project 2026</p></header><p class="status" role="status">Режим просмотра. Адреса и балансы ещё не подтверждены. Приём и перевод средств не активированы.</p><section class="assets" aria-label="Активы">${assets}</section><section class="external" aria-label="Личные фиатные средства"><h2>Фиатный USD</h2><article><h3>PayPal Personal → maib Visa / Mastercard</h3><p>Личный вывод через платёжного провайдера. Доступность вывода, валюта зачисления и комиссия требуют проверки в PayPal.</p><p>Пока не подтверждено. Баланс PayPal не импортируется автоматически и не включается в баланс кошелька.</p><p><a href="https://www.paypal.com/myaccount/money/" rel="noreferrer noopener" target="_blank">Открыть PayPal Wallet ↗</a> · <a href="https://www.maib.md/" rel="noreferrer noopener" target="_blank">Открыть maib ↗</a></p><p>Google — вход в наш кабинет, а не подтверждение банковской операции. Реквизиты карты вводятся только на сайте провайдера.</p></article><article><h3>Снимки внешних USD</h3>${snapshots}<p>Сведения для сверки, не текущий баланс кошелька. Не суммируются и не считаются поступлениями.</p><p><a href="https://www.paypal.com/reports/accountStatements" rel="noreferrer noopener" target="_blank">Выписки PayPal ↗</a> · Выписка maib — в личном приложении maibank.</p></article></section><section class="external" aria-label="Внешние источники"><h2>Внешние источники</h2><article><h3>BTC · Bybit</h3><p>Внешний депозитный адрес. Не учитывается в балансе личного кошелька.</p></article><article><h3>Paynet</h3><p>Запасной вариант: совместимость с фиатным USD без конвертации не подтверждена.</p></article></section></main></body></html>`;
}
