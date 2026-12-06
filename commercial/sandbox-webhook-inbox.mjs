import {createHash} from 'node:crypto';
import {verifySandboxWebhook} from './sandbox-webhook-signature.mjs';
// Trusted key and clock supplied by server. Autocommit database adapter.
// Receipt only: never grants entitlement or authorizes financial effects.
export async function receiveSandboxWebhook(db,input){
 try{
  if(!verifySandboxWebhook(input))return {action:'rejected'};
  const event=JSON.parse(input.body.toString('utf8'));
  if(!event||typeof event.eventId!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(event.eventId))return {action:'rejected'};
  const digest=createHash('sha256').update(input.body).digest();
  const result=await db.query('INSERT INTO commercial.sandbox_webhook_inbox(event_id,body_sha256) VALUES($1,$2) ON CONFLICT(event_id) DO NOTHING RETURNING event_id',[event.eventId,digest]);
  if(result.rowCount===1)return {action:'recorded'};
  const existing=await db.query('SELECT body_sha256 FROM commercial.sandbox_webhook_inbox WHERE event_id=$1',[event.eventId]);
  if(existing.rowCount===1&&Buffer.isBuffer(existing.rows[0].body_sha256)&&existing.rows[0].body_sha256.equals(digest))return {action:'duplicate'};
  return {action:'reconcile'};
 }catch{return {action:'reconcile'};}
}
