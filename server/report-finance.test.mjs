import test from 'node:test';
import assert from 'node:assert/strict';
import {createReportFinanceReader} from './report-finance.mjs';
const empty={unpaid_count:'0',linked_count:'0',settled_count:'0',gross_cents:'0',reconciled_count:'0',expense_cents:'0',tax_cents:'0'};
const paid={...empty,linked_count:'1',settled_count:'1',gross_cents:'4900'};
const read=row=>createReportFinanceReader({query:async sql=>{assert.match(sql,/FROM owner_finance\.report_summary$/);return {rows:[row]};}})();
test('unpaid and unreconciled reports never turn gross into net',async()=>{
 for(const row of [empty,{...empty,unpaid_count:'1'},paid]){
  const x=await read(row);assert.equal(x.netCents,null);assert.equal(x.ownerCents,null);assert.equal(x.projectCents,null);
 }
});
test('49/51 only after full reconciliation, negative profit produces no allocation',async()=>{
 const x=await read({...paid,reconciled_count:'1',expense_cents:'1000',tax_cents:'500'});
 assert.deepEqual([x.grossCents,x.netCents,x.ownerCents,x.projectCents],['4900','3400','1666','1734']);
 const loss=await read({...paid,reconciled_count:'1',expense_cents:'5000'});
 assert.deepEqual([loss.netCents,loss.ownerCents,loss.projectCents],['-100','0','0']);
 const partial=await read({...paid,linked_count:'2',settled_count:'2',gross_cents:'9800',reconciled_count:'1',expense_cents:'1000'});
 assert.equal(partial.netCents,null);
});
test('reject inconsistent or noncanonical aggregates',async()=>{
 for(const row of [{...paid,linked_count:'2'},{...paid,gross_cents:'49'},{...paid,reconciled_count:'2'},{...paid,expense_cents:'1'},{...paid,tax_cents:'-1'},{...paid,gross_cents:4900}])await assert.rejects(read(row));
});
