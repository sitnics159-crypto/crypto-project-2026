import { DatabaseSync } from 'node:sqlite';
import { chmodSync, existsSync, lstatSync, closeSync, openSync } from 'node:fs';
import { isAbsolute } from 'node:path';

// Isolated test ledger. Caller must verify webhook signature before invoking settle.
// Deploy only on a private persistent volume; never use ephemeral hosting storage.
export function openCommercialTestLedger(path) {
 if(typeof path!=='string'||!isAbsolute(path)) throw new Error('Absolute persistent path required');
 if(!existsSync(path)) closeSync(openSync(path,'wx',0o600));
 if(!lstatSync(path).isFile()) throw new Error('Invalid ledger file');
 chmodSync(path,0o600);
 const db=new DatabaseSync(path);
 db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;");
 db.exec(`CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, session_id TEXT UNIQUE, amount INTEGER NOT NULL CHECK(amount>0), currency TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0 CHECK(paid IN(0,1)));
 CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), received_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS payments(session_id TEXT PRIMARY KEY, order_id TEXT UNIQUE NOT NULL REFERENCES orders(id), amount INTEGER NOT NULL, currency TEXT NOT NULL);`);
 return {
  addOrder({id,amount,currency}) {
   if(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(id)||!Number.isSafeInteger(amount)||amount<=0||typeof currency!=='string'||!/^[a-z]{3}$/.test(currency)) throw new Error('Invalid order');
   db.prepare('INSERT INTO orders(id,amount,currency) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING').run(id,amount,currency);
   const row=db.prepare('SELECT amount,currency FROM orders WHERE id=?').get(id);
   if(row.amount!==amount||row.currency!==currency) throw new Error('Order conflict');
  },
  bindSession(id,sessionId) {
   if(typeof sessionId!=='string'||!/^cs_test_[A-Za-z0-9]+$/.test(sessionId)) throw new Error('Invalid test session');
   const r=db.prepare('UPDATE orders SET session_id=? WHERE id=? AND (session_id IS NULL OR session_id=?)').run(sessionId,id,sessionId);
   if(r.changes!==1) throw new Error('Session conflict');
  },
  settleVerifiedEvent(event) {
   const s=event?.data?.object;
   if(event?.livemode!==false||!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)||typeof event.id!=='string'||!/^evt_[A-Za-z0-9]+$/.test(event.id)||s?.livemode!==false||s.payment_status!=='paid'||s.mode!=='subscription'||typeof s.id!=='string'||!/^cs_test_[A-Za-z0-9]+$/.test(s.id)||typeof s.client_reference_id!=='string'||!Number.isSafeInteger(s.amount_total)||s.amount_total<=0||typeof s.currency!=='string') return 'rejected';
   db.exec('BEGIN IMMEDIATE');
   try {
    const prior=db.prepare('SELECT order_id FROM events WHERE id=?').get(event.id);
    if(prior){db.exec('COMMIT');return prior.order_id===s.client_reference_id?'duplicate':'rejected';}
    const order=db.prepare('SELECT * FROM orders WHERE id=?').get(s.client_reference_id);
    if(!order||order.session_id!==s.id||order.amount!==s.amount_total||order.currency!==s.currency){db.exec('ROLLBACK');return 'rejected';}
    db.prepare('INSERT INTO events VALUES(?,?,?)').run(event.id,order.id,Date.now());
    if(order.paid){db.exec('COMMIT');return 'duplicate';}
    db.prepare('INSERT INTO payments VALUES(?,?,?,?)').run(s.id,order.id,order.amount,order.currency);
    db.prepare('UPDATE orders SET paid=1 WHERE id=?').run(order.id);
    db.exec('COMMIT');return 'settled';
   } catch(e){db.exec('ROLLBACK');throw e;}
  },
  isPaid(id){return db.prepare('SELECT paid FROM orders WHERE id=?').get(id)?.paid===1;},
  close(){db.close();}
 };
}
