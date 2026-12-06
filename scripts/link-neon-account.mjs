import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function readLinkConfig(env) {
  const issuer = new URL(env.NEON_AUTH_BASE_URL);
  const database = new URL(env.COMMERCIAL_OPERATOR_DATABASE_URL);
  const authHost = issuer.hostname.split('.')[0];
  const dbHost = database.hostname.split('.')[0].replace(/-pooler$/, '');
  if (issuer.protocol !== 'https:' || issuer.username || issuer.password || issuer.port ||
      issuer.search || issuer.hash || !issuer.hostname.includes('.neonauth.') ||
      !/\.neon\.(tech|build)$/.test(issuer.hostname) ||
      !['postgres:', 'postgresql:'].includes(database.protocol) ||
      !database.hostname.endsWith('.neon.tech') || !database.username ||
      authHost !== dbHost || issuer.pathname !== database.pathname + '/auth') {
    throw new Error('Configure the Auth and database URLs for the same Neon endpoint and database.');
  }
  database.search = '';
  return { issuer: issuer.href, database: database.href };
}

export async function linkNeonAccount(client, { issuer, subject, userId, apply = false }) {
  if (!uuid.test(subject) || !uuid.test(userId)) throw new Error('Both IDs must be UUIDs.');
  subject = subject.toLowerCase();
  userId = userId.toLowerCase();

  await client.query(apply ? 'BEGIN' : 'BEGIN READ ONLY');
  try {
    const { rows: [target] } = await client.query(`
      SELECT
        EXISTS(SELECT 1 FROM neon_auth."user" WHERE id = $2::text::uuid AND "emailVerified" IS TRUE) AS verified,
        EXISTS(SELECT 1 FROM commercial.users WHERE id = $3::uuid) AS commercial_user,
        EXISTS(SELECT 1 FROM commercial.neon_identities
               WHERE issuer = $1 AND subject = $2 AND user_id = $3::uuid) AS already_linked,
        EXISTS(SELECT 1 FROM commercial.neon_identities
               WHERE issuer = $1 AND (subject = $2 OR user_id = $3::uuid)
                 AND NOT (subject = $2 AND user_id = $3::uuid)) AS conflict
    `, [issuer, subject, userId]);
    if (!target.verified || !target.commercial_user) {
      throw new Error('The verified Neon account or commercial user could not be found.');
    }
    if (target.conflict) throw new Error('An existing identity link conflicts with this request.');
    let status = target.already_linked ? 'already linked' : 'ready to link';
    if (apply && !target.already_linked) {
      const inserted = await client.query(`
        INSERT INTO commercial.neon_identities (issuer, subject, user_id)
        VALUES ($1, $2, $3::uuid)
        ON CONFLICT DO NOTHING
      `, [issuer, subject, userId]);
      if (inserted.rowCount !== 1) throw new Error('An identity link changed concurrently. Run the preview again.');
      status = 'linked';
    }
    await client.query('COMMIT');
    return status;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    subject: { type: 'string' },
    'user-id': { type: 'string' },
    apply: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false }
  } });
  if (values.help) {
    console.log('node scripts/link-neon-account.mjs --subject <Neon user UUID> --user-id <commercial user UUID> [--apply]');
    return;
  }
  if (!values.subject || !values['user-id']) throw new Error('Provide --subject and --user-id.');
  const { database, issuer } = readLinkConfig(process.env);
  const { Client } = await import('pg');
  const client = new Client({
    connectionString: database, ssl: { rejectUnauthorized: true },
    connectionTimeoutMillis: 5000, statement_timeout: 5000
  });
  try {
    await client.connect();
    const result = await linkNeonAccount(client, {
      issuer, subject: values.subject, userId: values['user-id'], apply: values.apply
    });
    console.log(result);
  } finally {
    await client.end().catch(() => {});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    // Do not print connection details or database diagnostics containing identity values.
    const safe = /^(Configure the Auth|The verified Neon|An existing identity|An identity link changed|Both IDs|Provide --)/;
    console.error(safe.test(error.message) ? error.message : 'Account link failed. Verify input and database access.');
    process.exitCode = 1;
  });
}
