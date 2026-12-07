import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const source = new URL('./sepolia-http.mjs', import.meta.url);
const startup = new URL('./commercial-startup.mjs', import.meta.url);

test('public HTTP factory does not statically import commercial startup or account modules', async () => {
  const code = await readFile(source, 'utf8');
  assert.doesNotMatch(code, /^\s*import\s+[^\n]*from\s+['"]\.\/(commercial[^'"]*|neon-account\.mjs)['"]/m);
  assert.match(code, /import\('\.\/commercial-startup\.mjs'\)/);
  assert.match(code, /import\('\.\/neon-account\.mjs'\)/);
});

test('read-only factory can be imported and serve health without any startup configuration', () => {
  const code = `import {createSepoliaHttpServer} from ${JSON.stringify(source.href)};
    const server = createSepoliaHttpServer();
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0,'127.0.0.1', resolve); });
    try {
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/healthz');
      if (response.status !== 200 || (await response.json()).status !== 'ok') throw Error('health');
      const account = await fetch('http://127.0.0.1:' + server.address().port + '/account');
      if (account.status !== 503) throw Error('account unexpectedly enabled');
    } finally { await new Promise(resolve => server.close(resolve)); }`;
  const r = spawnSync(process.execPath, ['--input-type=module','-e',code], {env:{PATH:process.env.PATH || ''}, encoding:'utf8', timeout:15000});
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stdout, /nonce_maintenance|commercial_database_probe/);
});

test('commercial startup without configured credentials does not launch workers or probes', () => {
  const code = `import {startCommercialInfrastructure} from ${JSON.stringify(startup.href)};
    import {EventEmitter} from 'node:events';
    const server = new EventEmitter();
    startCommercialInfrastructure(server);
    if (server.listenerCount('close') !== 0) throw Error('maintenance unexpectedly started');`;
  const r = spawnSync(process.execPath, ['--input-type=module','-e',code], {env:{PATH:process.env.PATH || ''}, encoding:'utf8', timeout:15000});
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  assert.deepEqual(JSON.parse(r.stdout.trim()), {event:'nonce_maintenance_config',modeEnabled:false,urlPresent:false});
});
