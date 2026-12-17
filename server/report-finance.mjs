import { allocateProfit } from '../commercial/profit-allocation.mjs';

// Only aggregated values; no customer identities, hashes, payment or evidence references.
const keys=['unpaid_count','linked_count','settled_count','gross_cents','reconciled_count','expense_cents','tax_cents'];
export function createReportFinanceReader(db) {
 return async()=>{
  const {rows}=await db.query('SELECT '+keys.map(k=>k+'::text').join(',')+' FROM owner_finance.report_summary');
  if(!Array.isArray(rows)||rows.length!==1)throw Error('Invalid report summary');
  const row=rows[0];
  if(!row||keys.some(k=>typeof row[k]!=='string'||! /^(0|[1-9][0-9]{0,37})$/.test(row[k])))throw Error('Invalid report summary amount');
  const [unpaid,linked,settled,gross,reconciled,expenses,tax]=keys.map(k=>BigInt(row[k]));
  if(linked!==settled||gross!==settled*4900n||reconciled>settled||(reconciled===0n&&(expenses!==0n||tax!==0n)))throw Error('Inconsistent report ledger');
  const reconciledAll=settled>0n&&settled===reconciled;
  const net=reconciledAll?gross-expenses-tax:null;
  const split=net===null?null:allocateProfit(net);
  return {currency:'USD',unpaidCount:unpaid.toString(),settledCount:settled.toString(),grossCents:gross.toString(),
   reconciledCount:reconciled.toString(),expenseCents:expenses.toString(),taxCents:tax.toString(),
   netCents:net===null?null:net.toString(),ownerCents:split===null?null:split.owner.toString(),
   projectCents:split===null?null:split.development.toString()};
 };
}
