import { createHash, createECDH, createPrivateKey, sign } from 'node:crypto';
const hash=(algorithm,x)=>createHash(algorithm).update(x).digest();
const sha=x=>hash('sha256',x), dsha=x=>sha(sha(x)), cat=(...b)=>Buffer.concat(b), h=s=>Buffer.from(s,'hex'), z=n=>Buffer.alloc(n);
const keyBytes=Buffer.alloc(32);keyBytes[31]=1; // publicly known synthetic test key only
const ecdh=createECDH('secp256k1');ecdh.setPrivateKey(keyBytes);
const raw=ecdh.getPublicKey(null,'uncompressed'), pub=ecdh.getPublicKey(null,'compressed');
const key=createPrivateKey({format:'jwk',key:{kty:'EC',crv:'secp256k1',x:raw.subarray(1,33).toString('base64url'),y:raw.subarray(33).toString('base64url'),d:keyBytes.toString('base64url')}});
export const address='bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';
export const program=hash('ripemd160',sha(pub)).toString('hex');
const N=BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141');
const integer=x=>{let s=x.toString(16);if(s.length%2)s='0'+s;let b=h(s);if(b[0]&128)b=cat(z(1),b);return cat(Buffer.from([2,b.length]),b);};
export function witness(message){
 const p=h(program), tag=sha(Buffer.from('BIP0322-signed-message')), m=sha(cat(tag,tag,Buffer.from(message)));
 const spend=cat(z(4),h('01'),z(32),h('ffffffff220020'),m,z(4),h('01'),z(8),h('160014'),p,z(4));
 const prev=cat(dsha(spend),z(4));
 const pre=cat(z(4),dsha(prev),dsha(z(4)),prev,h('1976a914'),p,h('88ac'),z(8),z(4),dsha(cat(z(8),h('016a'))),z(4),h('01000000'));
 const sig=sign('sha256',sha(pre),{key,dsaEncoding:'ieee-p1363'});
 const r=BigInt('0x'+sig.subarray(0,32).toString('hex'));let s=BigInt('0x'+sig.subarray(32).toString('hex'));if(s>N/2n)s=N-s;
 const body=cat(integer(r),integer(s)), der=cat(Buffer.from([48,body.length]),body);
 return cat(Buffer.from([2,der.length+1]),der,Buffer.from([1,33]),pub);
}
