import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../i18n.mjs',import.meta.url),'utf8');
const code=source.slice(source.indexOf('const preferenceKey='),source.lastIndexOf('\n}'));
function setup(saved,blocked=false){
 const ctx={locale:'ru',localStorage:{getItem(){if(blocked)throw Error('blocked');return saved},setItem(key,value){if(blocked)throw Error('blocked');saved=value}},button:{addEventListener(event,fn){ctx.click=fn}},apply(next){ctx.locale=next}};
 runInNewContext(code,ctx);
 return {ctx,saved:()=>saved};
}
test('restore English and persist Russian',()=>{const t=setup('en');assert.equal(t.ctx.locale,'en');t.ctx.click();assert.equal(t.saved(),'ru');});
test('default and invalid preference',()=>{for(const value of [null,'invalid'])assert.equal(setup(value).ctx.locale,'ru')});
test('blocked storage does not prevent switching',()=>{const t=setup(null,true);t.ctx.click();assert.equal(t.ctx.locale,'en')});
