import {createHash} from 'node:crypto';
import {launchAllows} from './launch-entitlements.mjs';
// Sandbox only. Query client must be a trusted server-side PostgreSQL adapter.
export function createTestSessionCheck(db){
 return async function allows(token,feature){
  try {
   if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)) return false;
   const hash=createHash('sha256').update(token).digest();
   const {rows}=await db.query(`SELECT s.user_id AS "userId", p.plan_id AS plan,
   p.status, 'launch-v1' AS "catalogVersion",
   floor(extract(epoch from p.starts_at)*1000)::text AS "startsAtMs",
   floor(extract(epoch from p.ends_at)*1000)::text AS "endsAtMs"
   FROM commercial.test_customer_sessions s
   JOIN commercial.test_launch_subscriptions p ON p.user_id=s.user_id
   WHERE s.token_hash=$1 AND s.revoked_at IS NULL
   AND s.created_at<=now() AND s.expires_at>now()
   AND p.status='active' AND p.starts_at<=now() AND p.ends_at>now()`,[hash]);
   if(rows.length!==1) return false;
   const row=rows[0];
   return launchAllows({...row,startsAtMs:Number(row.startsAtMs),endsAtMs:Number(row.endsAtMs)},feature);
  } catch {return false;}
 };
}
