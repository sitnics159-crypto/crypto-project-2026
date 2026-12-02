import { directionPercentages, compareAddressReports } from './insight-report.mjs';

const translations = {
  ru: {
    title: 'Crypto Insight Report',
    network: 'Ethereum Sepolia — тестовая сеть, не реальные финансовые активы',
    source: 'Источник: Blockscout',
    address: 'Адрес',
    generated: 'Дата формирования (UTC)',
    filter: 'Фильтр',
    filters: { all: 'Все', incoming: 'Входящие', outgoing: 'Исходящие' },
    loaded: 'Загружено записей',
    incoming: 'Входящие',
    outgoing: 'Исходящие',
    self: 'Переводы на собственный адрес',
    unknown: 'Не классифицировано',
    share: 'Доля',
    noData: 'Нет данных',
    more: 'Есть дополнительные страницы.',
    end: 'Источник не указал следующую страницу.',
    scope: 'Анализ только загруженных записей выбранного фильтра, не всей истории адреса.',
    disclaimer: 'Отчёт не подтверждает безопасность адреса и не является финансовой рекомендацией.'
  },
  en: {
    title: 'Crypto Insight Report',
    network: 'Ethereum Sepolia — test network, not real financial assets',
    source: 'Source: Blockscout',
    address: 'Address',
    generated: 'Generated at (UTC)',
    filter: 'Filter',
    filters: { all: 'All', incoming: 'Incoming', outgoing: 'Outgoing' },
    loaded: 'Records loaded',
    incoming: 'Incoming',
    outgoing: 'Outgoing',
    self: 'Self-transfers',
    unknown: 'Unclassified',
    share: 'Share',
    noData: 'No data',
    more: 'More pages are available.',
    end: 'The source did not provide a next page.',
    scope: 'Analysis covers only the loaded records for the selected filter, not the full address history.',
    disclaimer: 'This report does not confirm address safety and is not financial advice.'
  }
};

function validateReport(report) {
  if (!report || report.network !== 'Ethereum Sepolia' || !report.summary) throw new TypeError('Invalid report');
  if (!['all','incoming','outgoing'].includes(report.filter)) throw new TypeError('Invalid filter');
  if (typeof report.address !== 'string' || !/^0x[0-9a-f]{40}$/i.test(report.address)) throw new TypeError('Invalid report address');
  if (typeof report.generatedAt !== 'string' || !Number.isFinite(Date.parse(report.generatedAt))) throw new TypeError('Invalid report date');
  if (typeof report.hasMore !== 'boolean') throw new TypeError('Invalid pagination state');
  for (const key of ['loaded','incoming','outgoing','self','unknown']) {
    if (!Number.isSafeInteger(report.summary[key]) || report.summary[key] < 0) throw new TypeError('Invalid report summary');
  }
  if (['incoming','outgoing','self','unknown'].reduce((sum,key)=>sum+BigInt(report.summary[key]),0n) !== BigInt(report.summary.loaded)) throw new TypeError('Inconsistent report summary');
}

export function reportLines(report, locale = 'ru') {
  validateReport(report);
  if (!Object.hasOwn(translations, locale)) throw new TypeError('Unsupported report locale');
  const t = translations[locale], s = report.summary;
  const date = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'ru-RU', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'
  }).format(new Date(report.generatedAt));
  const number = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'ru-RU');
  const shares = directionPercentages(s);
  const percent = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'ru-RU', {style:'percent',maximumFractionDigits:2});
  return [
    t.title,
    t.network,
    t.source,
    t.address + ': ' + report.address,
    t.generated + ': ' + date,
    t.filter + ': ' + t.filters[report.filter],
    t.loaded + ': ' + number.format(s.loaded),
    t.incoming + ': ' + number.format(s.incoming),
    t.outgoing + ': ' + number.format(s.outgoing),
    t.self + ': ' + number.format(s.self),
    t.unknown + ': ' + number.format(s.unknown),
    ...['incoming','outgoing','self','unknown'].map(key => t.share + ' — ' + t[key] + ': ' + (shares[key] === null ? t.noData : percent.format(shares[key]/100))),
    report.hasMore ? t.more : t.end,
    t.scope,
    t.disclaimer
  ];
}
export function renderReport(container, report, locale = 'ru') {
  const lines = reportLines(report, locale);
  const doc = container.ownerDocument;
  const nodes = lines.map((line, index) => {
    const element = doc.createElement(index === 0 ? 'h2' : 'p');
    element.textContent = line;
    return element;
  });
  container.replaceChildren(...nodes);
}

export function comparisonTable(reports, locale = 'ru') {
  if (!Object.hasOwn(translations, locale)) throw new TypeError('Unsupported report locale');
  const t = translations[locale], lang = locale === 'en' ? 'en-US' : 'ru-RU';
  const percent = new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:2});
  const number = new Intl.NumberFormat(lang);
  const date = new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'});
  const keys = ['incoming','outgoing','self','unknown'];
  return {title:locale==='en'?'Address comparison':'Сравнение адресов',notes:[t.network,t.source,t.scope,t.disclaimer],headers:[t.address,t.generated,t.loaded,...keys.map(k=>t.share+' — '+t[k]),locale==='en'?'Pagination':'Страницы'],rows:compareAddressReports(reports).map(r=>[r.address,date.format(new Date(r.generatedAt)),number.format(r.loaded),...keys.map(k=>r.shares[k]===null?t.noData:percent.format(r.shares[k]/100)),r.hasMore?t.more:t.end])};
}
