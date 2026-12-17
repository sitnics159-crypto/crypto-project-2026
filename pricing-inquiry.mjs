const publicHash=/^0x[0-9a-fA-F]{64}$/;
const mailbox='sitnics159@gmail.com';

export function prepareReportRequest(value) {
  if(typeof value!=='string'||value.length>1500)throw new TypeError('Invalid scope');
  const hashes=value.trim().split(/\s+/).filter(Boolean);
  if(hashes.length<1||hashes.length>20||!hashes.every(h=>publicHash.test(h)))throw new TypeError('Invalid scope');
  const normalized=hashes.map(h=>h.toLowerCase());
  if(new Set(normalized).size!==normalized.length)throw new TypeError('Duplicate hash');
  const body=[
    'Hello Crypto Project 2026,',
    'I would like to discuss a one-time Ethereum Mainnet transaction research PDF report.',
    'Proposed price: USD 49. This is an inquiry only, not an order or payment instruction.',
    'Public transaction hashes ('+normalized.length+'):',
    ...normalized,
    '',
    'Please confirm the scope, availability, terms and approved payment channel before any payment.'
  ].join('\r\n');
  return {hashes:normalized,href:'mailto:'+mailbox+'?subject='+encodeURIComponent('Ethereum Mainnet research report inquiry')+'&body='+encodeURIComponent(body)};
}

if(typeof document!=='undefined') {
  const input=document.getElementById('pilot-hashes');
  const prepare=document.getElementById('pilot-prepare');
  const link=document.getElementById('pilot-email');
  const status=document.getElementById('pilot-request-status');
  if(input&&prepare&&link&&status){
    const reset=()=>{
      link.hidden=true;link.removeAttribute('href');status.textContent='';
    };
    input.addEventListener('input',reset);
    prepare.addEventListener('click',()=>{
      reset();
      try {
        const draft=prepareReportRequest(input.value);
        link.href=draft.href;link.hidden=false;
        status.textContent='Подготовлено / Prepared: '+draft.hashes.length+'. Ничего не отправлено / Nothing sent.';
      } catch {
        status.textContent='Введите от 1 до 20 уникальных публичных хешей Ethereum. / Enter 1–20 distinct public Ethereum transaction hashes.';
      }
    });
  }
}
