// Inputs must originate from trusted accounting and independent approval services.
export function verifyProfit(snapshot,approval){
 if(!snapshot||!approval||snapshot.reconciled!==true||approval.approved!==true)return null;
 const {periodId,revenueCents,expenseCents,taxCents,preparedBy}=snapshot;
 if(typeof periodId!=='string'||!periodId||typeof preparedBy!=='string'||!preparedBy||typeof approval.approvedBy!=='string'||!approval.approvedBy||approval.approvedBy===preparedBy)return null;
 if(approval.periodId!==periodId)return null;
 for(const field of ['revenueCents','expenseCents','taxCents']){
 if(typeof snapshot[field]!=='bigint'||snapshot[field]<0n||approval[field]!==snapshot[field])return null;
 }
 const net=revenueCents-expenseCents-taxCents;
 return approval.netCents===net?net:null;
}
