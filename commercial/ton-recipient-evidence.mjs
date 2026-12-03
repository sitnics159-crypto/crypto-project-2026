import {normalizeReceipt} from './dual-channel-receipts.mjs';
import {USDT_MASTER} from './ton-index-screening.mjs';
// Pure validation contract, not an independent network verifier.
// Evidence must come from trusted server-side chain verification, never a payer.
export function checkTonRecipientEvidence(input,e,expectedOwner){
 try{
  const r=normalizeReceipt(input);
  const address=/^0:[0-9a-f]{64}$/;
  const hash=/^[0-9a-f]{64}$/;
  if(r.channel!=='ton'||!address.test(expectedOwner)||!e)return false;
  return e.network==='mainnet'&&e.master===USDT_MASTER&&e.owner===expectedOwner&&
   address.test(e.recipientJettonWallet)&&e.derivedJettonWallet===e.recipientJettonWallet&&
   e.sourceTransactionHash===input.reference.toLowerCase()&&hash.test(e.recipientTransactionHash)&&
   e.recipientTransactionHash!==e.sourceTransactionHash&&
   e.inboundMessageHash===e.outboundMessageHash&&hash.test(e.inboundMessageHash)&&
   e.recipientSuccess===true&&e.recipientAborted===false&&e.finalized===true&&
   e.operation==='internal_transfer'&&e.amount===r.amount;
 }catch{return false;}
}
