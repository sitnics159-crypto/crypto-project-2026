// Sandbox-only maintenance runner. Dedicated database login required.
import { Client } from 'pg';
const interval = 15 * 60 * 1000;
export async function cleanupOnce(client) {
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL statement_timeout = '30s'");
    await client.query('SET LOCAL ROLE commercial_test_nonce_cleanup');
    const { rows } = await client.query('SELECT commercial.cleanup_test_google_nonces() AS removed');
    await client.query('COMMIT');
    return rows[0].removed;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}
export async function runMaintenance({connect, sleep, stopped, log}) {
  while (!stopped()) {
    let client;
    try {
      client = await connect();
      log({event:'nonce_cleanup', removed:await cleanupOnce(client)});
    } catch {
      log({event:'nonce_cleanup_failed'});
    } finally {
      if (client) await client.end().catch(() => {});
    }
    if (!stopped()) await sleep(interval);
  }
}
if (process.argv.includes('--run-sandbox')) {
  if (process.env.NONCE_MAINTENANCE_MODE !== 'sandbox' || !process.env.NONCE_MAINTENANCE_DATABASE_URL) throw new Error('Sandbox maintenance configuration required');
  let stop = false;
  for (const signal of ['SIGTERM','SIGINT']) process.once(signal, () => { stop = true; });
  await runMaintenance({
    connect: async () => {
      const client = new Client({connectionString:process.env.NONCE_MAINTENANCE_DATABASE_URL, connectionTimeoutMillis:10000});
      try { await client.connect(); return client; } catch (error) { await client.end().catch(() => {}); throw error; }
    },
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
    stopped: () => stop,
    log: event => console.log(JSON.stringify(event))
  });
}
