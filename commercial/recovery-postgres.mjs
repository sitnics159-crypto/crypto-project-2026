// Pool must use the dedicated recovery verifier identity.
export function recoveryPostgres(pool){
 return {
 async block(){await pool.query('SELECT commercial.block_test_finance()');},
 async withFinancialLock(fn){
 const client=await pool.connect();
 try{
 await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
 await client.query('SELECT pg_advisory_xact_lock(2026,151)');
 const result=await fn({
 async readRevocations(){
 const {rows}=await client.query('SELECT key_id FROM commercial.test_key_revocations ORDER BY key_id');
 const state=await client.query('SELECT checkpoint_sequence FROM commercial.test_recovery_gate WHERE singleton');
 if(state.rows.length>1)throw Error('Invalid recovery state');
 return {complete:true,sequence:state.rows.length===0?null:BigInt(state.rows[0].checkpoint_sequence),revokedKeyIds:rows.map(r=>r.key_id)};
 },
 async open(sequence,ids){
 const {rows}=await client.query('SELECT commercial.set_test_recovery_gate($1::bigint,$2::uuid[]) AS opened',[sequence.toString(),ids]);
 return rows[0]?.opened===true;
 }
 });
 await client.query('COMMIT');
 return result;
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }
 };
}
