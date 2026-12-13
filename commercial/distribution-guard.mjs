import {allocateProfit} from './profit-allocation.mjs';
// Input must be assembled by a trusted server from a consistent financial snapshot.
// Calculation only: does not authorize or execute transfers.
export function calculateDistribution(close) {
 if (!close || close.complete !== true || close.approved !== true ||
     close.unresolvedCount !== 0 || close.mismatchCount !== 0 ||
     typeof close.afterTaxProfitCents !== 'bigint') {
   return {status:'blocked',allocation:null};
 }
 return {status:'calculated',allocation:allocateProfit(close.afterTaxProfitCents)};
}
