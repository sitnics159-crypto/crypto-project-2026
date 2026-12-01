const assert = require('node:assert/strict');
const {chromium} = require('playwright');
(async()=>{
 const browser=await chromium.launch();
 try{
 const page=await browser.newPage();
 const a='0x'+'a'.repeat(40),b='0x'+'b'.repeat(40),h='0x'+'c'.repeat(64);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.addInitScript(()=>{window.printCalls=0;window.print=()=>window.printCalls++});
 await page.goto('http://127.0.0.1:4173/');
 await page.locator('#network-mainnet').click();
 await page.waitForURL('**/mainnet.html');
 assert.match(await page.title(),/Mainnet/);
 await page.locator('nav a').click();
 await page.waitForURL('http://127.0.0.1:4173/');
 assert.match(await page.title(),/Sepolia/);
 await page.locator('#network-mainnet').click();
 await page.waitForURL('**/mainnet.html');
 await page.locator('#language').selectOption('en');
 await page.reload();
 assert.equal(await page.locator('#language').inputValue(),'en');
 assert.equal(await page.locator('#lookup button').innerText(),'Check');
 // A deliberately non-abortable mocked transport tests generation guards independently of cancellation.
 await page.evaluate(({a,b,h})=>{
  window.pendingOld=null;window.pendingPage=null;
  window.fetch=async url=>{
   const u=new URL(url),parts=u.pathname.split('/'),q=parts[4];
   if(parts[2]!=='mainnet')throw Error('Wrong network');
   const json=x=>new Response(JSON.stringify(x),{headers:{'content-type':'application/json'}});
   if(parts[5]==='token-transfers'){
    if(q===a&&u.search)return new Promise(resolve=>window.pendingPage=()=>resolve(json({items:[],next_page_params:null})));
    return json({items:[{transaction_hash:h,from:{hash:q},to:{hash:q===a?b:a},total:{value:'9007199254740993123456',decimals:'6'},token:{symbol:'TEST'}}],next_page_params:{index:1}});
   }
   if(q===a&&window.delayOld)return new Promise(resolve=>window.pendingOld=()=>resolve(json({hash:a,coin_balance:'1'})));
   if(q===h)return json({hash:h,status:'ok',value:'1000000000000000001',fee:{value:'1'}});
   return json({hash:q,coin_balance:'1000000000000000001'});
  };
 },{a,b,h});
 const submit=async q=>{await page.locator('#query').fill(q);await page.locator('#lookup button').click()};
 const ready=()=>page.waitForFunction(()=>document.querySelector('#status').textContent==='OK — Ethereum Mainnet');
 await submit(a);await ready();
 assert.match(await page.locator('#summary').innerText(),/1\.000000000000000001 ETH/);
 assert.match(await page.locator('#transfers').innerText(),/9007199254740993\.123456/);
 await page.locator('#report').click();
 const report=await page.locator('#report-text').innerText();
 assert.match(report,/Ethereum Mainnet/);assert.ok(report.includes(a));assert.match(report,/loaded: 1/);assert.match(report,/outgoing: 1/);
 await page.locator('#language').selectOption('ru');
 assert.match(await page.locator('#summary').innerText(),/Баланс: 1\.000000000000000001 ETH/);
 assert.match(await page.locator('#report-text').innerText(),/Загружено: 1/);
 assert.match(await page.locator('#report-text').innerText(),/Исходящие: 1/);
 assert.match(await page.locator('#report-text').innerText(),/Есть ещё страницы: Да/);
 assert.equal(await page.locator('#status').innerText(),'Успешно — Ethereum Mainnet');
 await page.locator('#language').selectOption('en');
 assert.equal(await page.locator('#report-text').innerText(),report);
 await page.locator('#print').click();assert.equal(await page.evaluate(()=>window.printCalls),1);
 await page.emulateMedia({media:'print'});
 assert.equal(await page.locator('#report-panel').isVisible(),true);
 assert.equal(await page.locator('#details').isVisible(),false);
 assert.equal(await page.locator('#lookup').isVisible(),false);
 const pdf=await page.pdf({format:'A4'});assert.equal(pdf.subarray(0,4).toString(),'%PDF');
 await page.emulateMedia({media:'screen'});
 await page.locator('#more').click();
 await page.waitForFunction(()=>!!window.pendingPage);
 await submit(b);await ready();
 await page.evaluate(()=>window.pendingPage());
 assert.equal(await page.locator('#more').isEnabled(),true);
 assert.equal(await page.locator('#report-panel').isVisible(),false);
 assert.ok((await page.locator('#summary').innerText()).includes(b));
 await page.evaluate(()=>window.delayOld=true);
 await submit(a);await page.waitForFunction(()=>!!window.pendingOld);
 await submit(b);await ready();
 await page.evaluate(()=>window.pendingOld());
 await page.waitForFunction(()=>document.querySelector('#summary').textContent.includes('1.000000000000000001 ETH'));
 assert.ok((await page.locator('#summary').innerText()).includes(b));
 await submit(h);await ready();
 assert.match(await page.locator('#summary').innerText(),/Fee: 0\.000000000000000001 ETH/);
 assert.equal(await page.locator('#report').isDisabled(),true);
 await page.locator('#language').selectOption('ru');
 assert.match(await page.locator('#summary').innerText(),/Комиссия: 0\.000000000000000001 ETH/);
 await submit('invalid');
 await page.waitForFunction(()=>document.querySelector('#status').textContent==='Некорректный адрес или хеш транзакции');
 await page.locator('#language').selectOption('en');
 assert.equal(await page.locator('#status').innerText(),'Invalid address or transaction hash');
 assert.deepEqual(errors,[]);
 console.log('Mainnet network navigation, exact ETH/ERC20, report, print PDF and stale lookup/pagination checks passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
