import {screenNewReceipts} from './ton-new-receipt-screen.mjs';
const r=await screenNewReceipts();
console.log(JSON.stringify({status:r.status,complete:r.complete,indexLimitReached:r.indexLimitReached,remaining:r.remaining,candidates:r.rows.filter(x=>x.status==='candidate').length,unverified:r.rows.filter(x=>x.status==='unverified').length}));
