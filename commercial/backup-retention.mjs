// Advisory guard for a trusted, complete inventory; no deletion side effects.
export function canRetireKey({keyId,activeId,inventoryComplete,archives}={}){
 if(typeof keyId!=='string'||!keyId||typeof activeId!=='string'||!activeId||keyId===activeId||inventoryComplete!==true||!Array.isArray(archives))return false;
 return archives.every(a=>a&&typeof a.keyId==='string'&&a.keyId.length>0&&a.keyId!==keyId);
}
