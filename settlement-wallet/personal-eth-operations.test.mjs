import test from 'node:test';
import assert from 'node:assert/strict';
import { createPersonalEthOperations } from './personal-eth-operations.mjs';

test('Reject missing transaction adapter', () => {
    assert.throws(
        () => createPersonalEthOperations({}),
        /transaction required/
    );
});

test('Read operations for authenticated owner', async () => {
    const store = createPersonalEthOperations({
        withTransaction: async work => work({
            query: async (sql, params) => {
                assert.match(sql, /WHERE owner_id = \$1/);
                assert.deepEqual(params, ['owner-1']);
                return { rows: [] };
            }
        })
    });

    assert.deepEqual(await store.list('owner-1'), []);
});

test('Reject invalid owner before database access', async () => {
    const store = createPersonalEthOperations({
        withTransaction: async () => {
            assert.fail('Unexpected database access');
        }
    });

    for (const id of ['', ' ', null, 'x'.repeat(257)]) {
        await assert.rejects(store.list(id), /invalid owner/);
    }
});
