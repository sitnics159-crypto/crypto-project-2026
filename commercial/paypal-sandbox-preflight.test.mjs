import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPayPalSandbox } from './paypal-sandbox-preflight.mjs';

const sandbox = { PAYPAL_MODE: 'sandbox', PAYPAL_SANDBOX_CLIENT_ID: 'test-id', PAYPAL_SANDBOX_CLIENT_SECRET: 'test-secret' };
const rejectFetch = () => { assert.fail('network call forbidden'); };
test('default, live mode and missing credentials fail closed without network', async () => {
  for (const env of [{}, { ...sandbox, PAYPAL_MODE: 'live' }, { PAYPAL_MODE: 'sandbox' }, { ...sandbox, PAYPAL_SANDBOX_CLIENT_ID: 'a:b' }]) {
    const result = await checkPayPalSandbox({ env, fetchImpl: rejectFetch });
    assert.ok(['sandbox_not_enabled', 'credentials_missing_or_invalid'].includes(result.status));
    assert.equal(result.liveEnabled, false);
    assert.equal(result.fundsMoved, false);
  }
});
test('only the fixed sandbox OAuth endpoint is contacted; secrets and tokens are excluded from report', async () => {
  let calls = 0;
  const result = await checkPayPalSandbox({
    env: { ...sandbox, PAYPAL_BASE_URL: 'https://api-m.paypal.com' },
    fetchImpl: async (url, opts) => {
      calls++;
      assert.equal(url, 'https://api-m.sandbox.paypal.com/v1/oauth2/token');
      assert.equal(opts.method, 'POST');
      assert.equal(opts.redirect, 'error');
      assert.equal(opts.body, 'grant_type=client_credentials');
      assert.equal(opts.headers.Authorization, 'Basic ' + Buffer.from('test-id:test-secret').toString('base64'));
      return new Response(JSON.stringify({ access_token: 'private-token', token_type: 'Bearer' }), { status: 200 });
    },
  });
  assert.equal(calls, 1);
  assert.deepEqual(result, { provider: 'paypal', mode: 'sandbox', status: 'sandbox_authenticated', liveEnabled: false, fundsMoved: false });
});
test('provider rejection, failure and invalid response are not success', async () => {
  for (const [response, status] of [[new Response('secret error', { status: 401 }), 'credentials_rejected'], [new Response('', { status: 503 }), 'provider_error'], [new Response('{}'), 'unexpected_response']]) {
    const result = await checkPayPalSandbox({ env: sandbox, fetchImpl: async () => response });
    assert.equal(result.status, status);
  }
  const result = await checkPayPalSandbox({ env: sandbox, fetchImpl: async () => { throw Error('private-token'); } });
  assert.equal(result.status, 'provider_unreachable');
  assert.equal(JSON.stringify(result).includes('private-token'), false);
});
