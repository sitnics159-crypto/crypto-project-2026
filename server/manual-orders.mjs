const prices=Object.freeze({basic:900,pro:2900,business:9900});
export function createManualOrderService(db,issuer){
 return async (subject,plan)=>{
  if(typeof subject!=='string'||!Object.hasOwn(prices,plan))throw Error('Invalid order');
  const {rows}=await db.query(
   'SELECT * FROM commercial.request_manual_order($1,$2,$3)',[issuer,subject,plan]);
  const row=rows[0];
  if(rows.length!==1||typeof row?.id!=='string'||row.amount_cents!==prices[plan]||row.plan_id!==plan)throw Error('Invalid order result');
  return {id:row.id,plan,amountCents:row.amount_cents,currency:'USD',status:'awaiting_payment_instructions'};
 };
}
