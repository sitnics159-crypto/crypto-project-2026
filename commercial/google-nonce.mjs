import {randomBytes,createHash} from 'node:crypto';
const valid=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const hash=v=>createHash('sha256').update(v,'utf8').digest();
// browserSecret must originate from a trusted server-side browser session.
// db must commit each statement before resolving.
export function createGoogleNonceStore(db){
 return {
  async issue(browserSecret){
   try {
    if(!valid(browserSecret))return null;
    const nonce=randomBytes(32).toString('hex');
    const r=await db.query("WITH t AS (SELECT clock_timestamp() AS ts) INSERT INTO commercial.test_google_nonces(nonce_hash,browser_hash,created_at,expires_at) SELECT $1,$2,ts,ts+interval '5 minutes' FROM t RETURNING expires_at",[hash(nonce),hash(browserSecret)]);
    return r.rowCount===1?nonce:null;
   }catch{return null;}
  },
  async consume(browserSecret,nonce){
   try {
    if(!valid(browserSecret)||!valid(nonce))return false;
    const r=await db.query("UPDATE commercial.test_google_nonces SET consumed_at=clock_timestamp() WHERE nonce_hash=$1 AND browser_hash=$2 AND consumed_at IS NULL AND expires_at>clock_timestamp() AND created_at<=clock_timestamp() RETURNING nonce_hash",[hash(nonce),hash(browserSecret)]);
    return r.rowCount===1;
   }catch{return false;}
  }
 };
}
