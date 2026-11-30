import {createSandboxRpc} from './payment-rpc.mjs';
export function createSandboxPaymentService({ledger,endpoint,fetcher=fetch}){
 const rpc=createSandboxRpc(endpoint,fetcher);
 return Object.freeze({
  async confirmForPayer(invoiceId,hash,verifiedPayer){
   if(typeof invoiceId!=='string'||!invoiceId.trim()||invoiceId.length>128||typeof hash!=='string'||!/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error('Invalid payment request');
   if(!ledger.belongsToPayer(invoiceId,verifiedPayer)) return false;
   const evidence=await rpc(hash);
   return ledger.settle(invoiceId,evidence,Date.now());
  },
  async confirm(invoiceId,hash){
   if(typeof invoiceId!=='string'||!invoiceId.trim()||invoiceId.length>128||typeof hash!=='string'||!/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error('Invalid payment request');
   const evidence=await rpc(hash);
   return ledger.settle(invoiceId,evidence,Date.now());
  }
 });
}
