import {createHash} from 'node:crypto';
export function approvalDigest(p){
 if(!p)throw new TypeError('Missing proposal');
 const fields=['periodId','preparedBy','reviewerId','sessionId','challengeId'];
 for(const k of fields)if(typeof p[k]!=='string'||!p[k]||p[k].length>512)throw new TypeError('Invalid '+k);
 const amounts=['revenueCents','expenseCents','taxCents'];
 for(const k of amounts)if(typeof p[k]!=='bigint'||p[k]<0n||p[k]>9223372036854775807n)throw new TypeError('Invalid '+k);
 return createHash('sha256').update(JSON.stringify(['CP2026:sandbox:profit:v1',...fields.map(k=>p[k]),...amounts.map(k=>p[k].toString())]),'utf8').digest('hex');
}
