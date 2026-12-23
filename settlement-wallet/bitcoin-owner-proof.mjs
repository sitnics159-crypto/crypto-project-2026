import {createHash,createPublicKey,verify} from 'node:crypto';
const hex=s=>Buffer.from(s,'hex');
const cat=(...b)=>Buffer.concat(b);
const sha=b=>createHash('sha256').update(b).digest();
const dsha=b=>sha(sha(b));
const zero=n=>Buffer.alloc(n);
const tag=sha(Buffer.from('BIP0322-signed-message'));
const order=BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141');
// Only canonical simple P2WPKH witnesses. No broadcast or transaction API.
export function verifyBitcoinSimpleProof(programHex,message,signature){
 try{
  if(typeof programHex!=='string'||!/^[0-9a-f]{40}$/.test(programHex)||typeof message!=='string'||Buffer.byteLength(message)>4096||typeof signature!=='string'||signature.length>160)return false;
  const encoded=signature.startsWith('smp')?signature.slice(3):signature;
  const w=Buffer.from(encoded,'base64');
  if(w.toString('base64')!==encoded||w[0]!==2)return false;
  const n=w[1];
  if(n<9||n>73||w.length!==n+36||w[n+2]!==33||w[n+1]!==1)return false;
  const der=w.subarray(2,n+1), pub=w.subarray(n+3);
  if(pub[0]!==2&&pub[0]!==3)return false;
  if(der[0]!==48||der[1]!==der.length-2||der[2]!==2)return false;
  const rl=der[3], si=4+rl;
  if(!rl||der[si]!==2)return false;
  const sl=der[si+1];
  if(!sl||si+2+sl!==der.length)return false;
  const ints=[der.subarray(4,si),der.subarray(si+2)];
  if(ints.some(b=>b[0]&128||b.length>1&&b[0]===0&&!(b[1]&128)))return false;
  const [r,s]=ints.map(b=>BigInt('0x'+b.toString('hex')));
  if(r<=0n||r>=order||s<=0n||s>order/2n)return false;
  const program=hex(programHex);
  if(!createHash('ripemd160').update(sha(pub)).digest().equals(program))return false;
  const msg=sha(cat(tag,tag,Buffer.from(message)));
  const spend=cat(zero(4),hex('01'),zero(32),hex('ffffffff220020'),msg,zero(4),hex('01'),zero(8),hex('160014'),program,zero(4));
  const outpoint=cat(dsha(spend),zero(4));
  const preimage=cat(zero(4),dsha(outpoint),dsha(zero(4)),outpoint,hex('1976a914'),program,hex('88ac'),zero(8),zero(4),dsha(cat(zero(8),hex('016a'))),zero(4),hex('01000000'));
  const key=createPublicKey({key:cat(hex('3036301006072a8648ce3d020106052b8104000a032200'),pub),format:'der',type:'spki'});
  return verify('sha256',sha(preimage),key,der);
 }catch{return false;}
}
