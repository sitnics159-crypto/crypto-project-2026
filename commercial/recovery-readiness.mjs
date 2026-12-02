// Trusted server health snapshot only. Advisory until wired into payment processing.
export function recoveryReady(state,now=Date.now()){
 if(!state||!Number.isSafeInteger(now)||state.walArchiving!==true||state.independentStorage!==true||state.restoreVerified!==true||state.synchronousDurability!==true)return false;
 const {lastArchiveAt,lastRestoreAt}=state;
 return Number.isSafeInteger(lastArchiveAt)&&Number.isSafeInteger(lastRestoreAt)&&lastArchiveAt>=0&&lastRestoreAt>=0&&lastArchiveAt<=now&&lastRestoreAt<=now&&now-lastArchiveAt<=300000&&now-lastRestoreAt<=604800000;
}
