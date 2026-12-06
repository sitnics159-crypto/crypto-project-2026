import {normalizeReceipt} from './dual-channel-receipts.mjs';
// Pure evidence validation, not an RPC client or authorization boundary.
// Caller must obtain evidence from a trusted mainnet RPC, never from a customer.
export function checkEthereumEvidence(input, evidence, expectedRecipient) {
 const r=normalizeReceipt(input);
 if(r.channel!=='ethereum') return false;
 const address=/^0x[0-9a-f]{40}$/i;
 const hex=/^0x(?:0|[1-9a-f][0-9a-f]*)$/i;
 const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
 const {chainId,transaction:t,receipt:s,finalizedBlock:f,canonicalBlock:b}=evidence??{};
 if(chainId!=='0x1'||!address.test(expectedRecipient??'')||!t||!s||!f||!b) return false;
 if(!same(t.hash,input.reference)||!same(s.transactionHash,input.reference)||!same(t.to,expectedRecipient)||!same(s.to,expectedRecipient)||s.status!=='0x1'||t.input!=='0x')return false;
 if(![t.value,t.blockNumber,s.blockNumber,f.number,b.number].every(x=>typeof x==='string'&&hex.test(x)))return false;
 if(!/^0x[0-9a-f]{64}$/i.test(s.blockHash??'')||!same(t.blockHash,s.blockHash)||!same(b.hash,s.blockHash))return false;
 return BigInt(t.value)===BigInt(r.amount)&&BigInt(t.blockNumber)===BigInt(s.blockNumber)&&BigInt(b.number)===BigInt(s.blockNumber)&&BigInt(s.blockNumber)<=BigInt(f.number);
}
// Paynet stays pending until a trusted statement reconciliation process exists.
export function paynetVerificationStatus(){return 'unverified';}
