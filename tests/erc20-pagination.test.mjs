import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function tokenTransferPageKey('),html.indexOf('function tokenTransferKey('));
function check(page,seen=[]){
 const context={URLSearchParams,page,tokenTransferSeenPages:new Set(seen),tokenTransferLoadError:''};
 runInNewContext(source+'\nresult=safeTokenTransferNext(page);',context);
 return context;
}
test('end of pagination is not an error',()=>{assert.equal(check(null).result,null);assert.equal(check(null).tokenTransferLoadError,'')});
test('valid cursor is accepted',()=>{const page={block_number:123};assert.equal(check(page).result,page)});
test('duplicate and malformed cursors report errors',()=>{for(const page of [[],false,42,'bad',{}, {block_number:{nested:1}}, {block_number:123}]){const result=check(page,['block_number=123']);assert.equal(result.result,null);assert.ok(result.tokenTransferLoadError)}});
