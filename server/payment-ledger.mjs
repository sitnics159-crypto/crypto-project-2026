import { DatabaseSync } from 'node:sqlite';
import { verifySandboxEvidence } from './payment-sandbox.mjs';

export function openSandboxLedger(path) {
 const db=new DatabaseSync(path);
 db.exec("CREATE TABLE IF NOT EXISTS invoices (id TEXT PRIMARY KEY, payload TEXT NOT NULL, payment_hash TEXT UNIQUE)");
 return {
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
    db.exec('COMMIT');return true;
   } catch(e){db.exec('ROLLBACK');throw e;}
  },
  close(){db.close();}
 };
}
