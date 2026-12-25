import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptNativeTrustBitcoin,
  connectDesktopBitcoin
} from './personal-proof-ui.mjs';

test('BTC authorization failure stops proof', async () => {
  const wallet = adaptNativeTrustBitcoin({
    trustwallet: {
      bitcoin: {
        requestAccounts: async () => {
          throw Object.assign(Error('Unauthorized'), {code:4100});
        },
        signMessage: async () => {
          assert.fail('Unexpected signing');
        }
      }
    }
  });

  await assert.rejects(
    connectDesktopBitcoin({
      wallet,
      address: 'test-address',
      signal: new AbortController().signal,
      issueChallenge: async () => {
        assert.fail('Unexpected challenge');
      },
      verifyProof: async () => {
        assert.fail('Unexpected verification');
      }
    }),
    /extension_unauthorized/
  );
});

test('BTC connection can retry after authorization failure', async () => {
  let attempts = 0;
  const wallet = adaptNativeTrustBitcoin({
    trustwallet: {
      bitcoin: {
        requestAccounts: async () => {
          attempts++;
          if (attempts === 1) {
            throw Object.assign(Error('Unauthorized'), {code:4100});
          }
          return ['test-address'];
        },
        signMessage: async () => {
          assert.fail('Unexpected signing');
        }
      }
    }
  });

  const connect = wallet.features['bitcoin:connect'];
  await assert.rejects(connect.connect(), /Unauthorized/);
  const result = await connect.connect();
  assert.equal(result.accounts[0].address, 'test-address');
  assert.equal(attempts, 2);
});
