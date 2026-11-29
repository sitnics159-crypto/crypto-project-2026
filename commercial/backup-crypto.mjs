import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
const header=Buffer.from('CP26B1');
function checkKey(key){if(!Buffer.isBuffer(key)||key.length!==32)throw new TypeError('32-byte key required');}
export function encryptBackup(data,key){
 checkKey(key); if(!Buffer.isBuffer(data))throw new TypeError('Buffer required');
 const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);
 cipher.setAAD(header);
 const body=Buffer.concat([cipher.update(data),cipher.final()]);
 return Buffer.concat([header,nonce,cipher.getAuthTag(),body]);
}
export function decryptBackup(data,key){
 checkKey(key);
 if(!Buffer.isBuffer(data)||data.length<34||!data.subarray(0,6).equals(header))throw new Error('Invalid backup format');
 const decipher=createDecipheriv('aes-256-gcm',key,data.subarray(6,18));
 decipher.setAAD(header);decipher.setAuthTag(data.subarray(18,34));
 return Buffer.concat([decipher.update(data.subarray(34)),decipher.final()]);
}
