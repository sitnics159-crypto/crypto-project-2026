import {createWalletChallenges} from './payment-wallet-challenge.mjs';

export async function createEthereumWalletChallenges({origin,clock}){
 const {verifyMessage}=await import('ethers');
 return createWalletChallenges({origin,clock,verifySignature(message,signature){
  try {return verifyMessage(message,signature);} catch {return null;}
 }});
}
