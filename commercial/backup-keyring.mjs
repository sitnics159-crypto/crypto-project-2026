import {encryptBackup,decryptBackup} from './backup-crypto.mjs';
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(id);
function keyFor(keys,id){
 if(!(keys instanceof Map)||!validId(id)||!keys.has(id))throw new Error('Backup key unavailable');
 return keys.get(id);
}
// Key material is supplied by a trusted secret provider, never persisted here.
export function sealBackup(data,keys,activeId){
 const key=keyFor(keys,activeId),id=Buffer.from(activeId,'ascii');
 return Buffer.concat([Buffer.from([id.length]),id,encryptBackup(Buffer.concat([Buffer.from([id.length]),id,data]),key)]);
}
export function openBackup(archive,keys){
 if(!Buffer.isBuffer(archive)||archive.length<2)throw new Error('Invalid archive');
 const n=archive[0];if(n<1||n>64||archive.length<=n+1)throw new Error('Invalid key identifier');
 const prefix=archive.subarray(0,n+1),id=prefix.subarray(1).toString('latin1');
 const plain=decryptBackup(archive.subarray(n+1),keyFor(keys,id));
 if(plain.length<n+1||!plain.subarray(0,n+1).equals(prefix))throw new Error('Key identifier authentication failed');
 return plain.subarray(n+1);
}
