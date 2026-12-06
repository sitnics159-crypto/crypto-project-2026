import {lookupTonRecipient} from './ton-recipient-source.mjs';
// Gross inbound value, not net balance credit. Never activates payments.
export async function screenNativeTon({messageHash,amount},recipient,options){
 if(typeof amount!=='string'||! /^[1-9][0-9]{0,35}$/.test(amount))return false;
 const t=await lookupTonRecipient(messageHash,recipient,options);
 const m=t?.in_msg;
 return !!m&&typeof m.source==='string'&&/^0:[0-9a-f]{64}$/i.test(m.source)&&m.value===amount&&t.description?.destroyed===false&&t.description?.action?.success===true;
}
