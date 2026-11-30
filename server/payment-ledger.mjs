import { DatabaseSync } from 'node:sqlite';
import { verifySandboxEvidence } from './payment-sandbox.mjs';

export function openSandboxLedger(path) {
 const db=new DatabaseSync(path);
 db.exec("CREATE TABLE IF NOT EXISTS invoices (id TEXT PRIMARY KEY, payload TEXT NOT NULL, payment_hash TEXT UNIQUE)");
 db.exec('CREATE TABLE IF NOT EXISTS sandbox_entitlements (invoice_id TEXT PRIMARY KEY, activated_at INTEGER NOT NULL)');
 return {
  belongsToPayer(id,verifiedPayer) {
   if(typeof verifiedPayer!=='string'||!/^0x[0-9a-f]{40}$/i.test(verifiedPayer)) return false;
   const row=db.prepare('SELECT payload FROM invoices WHERE id=?').get(id);
   return !!row && JSON.parse(row.payload).payer===verifiedPayer.toLowerCase();
  },
  isActivated(id) { return !!db.prepare('SELECT invoice_id FROM sandbox_entitlements WHERE invoice_id=?').get(id); },
  add(invoice) {
   if(invoice.mode!=='sandbox'||invoice.chainId!==11155111||invoice.status!=='pending') throw new Error('Invalid sandbox invoice');
   db.prepare('INSERT INTO invoices(id,payload) VALUES (?,?)').run(invoice.id,JSON.stringify(invoice));
  },
  settle(id,evidence,now=Date.now()) {
   db.exec('BEGIN IMMEDIATE');
   try {
    const row=db.prepare('SELECT * FROM invoices WHERE id=?').get(id);
    if(!row||row.payment_hash||!verifySandboxEvidence(JSON.parse(row.payload),evidence,now)) {db.exec('ROLLBACK');return false;}
    const hash=evidence.hash.toLowerCase();
    if(db.prepare('SELECT id FROM invoices WHERE payment_hash=?').get(hash)){db.exec('ROLLBACK');return false;}
    db.prepare('UPDATE invoices SET payment_hash=? WHERE id=?').run(hash,id);
    db.prepare('INSERT INTO sandbox_entitlements(invoice_id,activated_at) VALUES (?,?)').run(id,now);
    db.exec('COMMIT');return true;
   } catch(e){db.exec('ROLLBACK');throw e;}
  },
  close(){db.close();}
 };
}
