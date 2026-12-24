import test from 'node:test';
import assert from 'node:assert/strict';
import { createPersonalWalletStore } from './personal-wallet-store.mjs';

test('USD observations are isolated by owner', async () => {
  const records = {
    'owner-a': [{provider:'paypal',currency:'USD',amount:'100.00'}],
    'owner-b': [{provider:'paypal',currency:'USD',amount:'200.00'}]
  };

  const store = createPersonalWalletStore({
    withTransaction: async fn => fn({
      query: async (sql, values) => {
        assert.match(sql,/owner_id=\$1/);
        return {
          rows: sql.includes('fiat_snapshots')
            ? records[values[0]] ?? []
            : []
        };
      }
    })
  });

  const a = await store.restore('owner-a');
  const b = await store.restore('owner-b');

  assert.equal(a.fiatSnapshots[0].amount,'100.00');
  assert.equal(b.fiatSnapshots[0].amount,'200.00');
  assert.deepEqual(
    await store.restore('owner-a'), a
  );
  assert.deepEqual(
    (await store.restore('unknown')).fiatSnapshots, []
  );
});

test('Invalid owner identifiers are rejected', async () => {
  const store = createPersonalWalletStore({
    withTransaction: async () => {
      assert.fail('Database must not be accessed');
    }
  });

  for (const id of [null,undefined,'','   ',123]) {
    await assert.rejects(store.restore(id));
  }
});
