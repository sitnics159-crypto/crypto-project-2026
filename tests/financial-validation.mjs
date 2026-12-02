import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const context=vm.createContext({latestEthUsdPrice:3000,document:{documentElement:{lang:'en'}}});
for(const name of ['parseUnsigned','weiToEth','validTokenDecimals','formatUsd','formatPercent','formatFeeDisplay']){
 const start=script.indexOf('function '+name+'(');
 assert.ok(start>=0,name);
 const end=script.indexOf('\nfunction ',start+1);
 vm.runInContext(script.slice(start,end<0?undefined:end),context);
}
for(const value of [-1,'-1',' ','0x10','1e3',true,[],null,Number.MAX_SAFE_INTEGER+1]){
 assert.throws(()=>context.parseUnsigned(value));
 assert.equal(context.weiToEth(value),'Не удалось определить');
}
for(const [value,expected] of [['0',0],['18',18],[255,255],[256,null],[-1,null],[' ',null],[true,null],[[],null],['0x12',null],['1e2',null],[null,null],['1.5',null]])assert.equal(context.validTokenDecimals(value),expected);
assert.equal(context.parseUnsigned((2n**256n-1n).toString()),2n**256n-1n);
assert.equal(context.weiToEth('1'),'0.000000000000000001 ETH');
assert.equal(context.weiToEth('1000000000000000000'),'1 ETH');
assert.match(context.formatFeeDisplay('1'),/< \$0\.01/);
assert.match(context.formatFeeDisplay('0'),/\$0\.00/);
assert.equal(context.formatUsd(1234.5),new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(1234.5));
context.document.documentElement.lang='ru';
assert.equal(context.formatUsd(1234.5),new Intl.NumberFormat('ru-RU',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(1234.5));
assert.equal(context.formatPercent(1.234),'1,23% за 24 ч');
context.document.documentElement.lang='en';
assert.equal(context.formatPercent(1.234),'1.23% in 24h');
console.log('Financial regression assertions passed');

const paginationStart=script.indexOf('const tokenTransferSeenPages=new Set();');
const paginationEnd=script.indexOf('function filteredTokenTransfers(){');
assert.ok(paginationStart>=0 && paginationEnd>paginationStart);
const paginationContext=vm.createContext({URLSearchParams,tokenTransferLoadError:''});
vm.runInContext(script.slice(paginationStart,paginationEnd),paginationContext);
vm.runInContext(`
const a={
 transaction_hash:'0x'+'a'.repeat(64),
 log_index:1,
 token:{address_hash:'0x'+'b'.repeat(40)}
};
const b={...a,log_index:2};
const c={...a,log_index:null};
globalThis.results=[
 mergeTokenTransfers([], [a,a]).length===1,
 mergeTokenTransfers([a], [a,b]).length===2,
 mergeTokenTransfers([], [c,c]).length===2,
 mergeTokenTransfers([], [a,{...a,log_index:'01'}]).length===1,
 safeTokenTransferNext({block_number:100})!==null,
 safeTokenTransferNext({})===null
];
tokenTransferSeenPages.add(tokenTransferPageKey({block_number:100}));
results.push(safeTokenTransferNext({block_number:100})===null);
tokenTransferSeenPages.clear();
results.push(safeTokenTransferNext({block_number:100})!==null);
`,paginationContext);
paginationContext.results.forEach((ok,i)=>{
 assert.ok(ok,'ERC20 regression '+(i+1));
});
console.log('ERC20 pagination regression: 8/8 passed');
