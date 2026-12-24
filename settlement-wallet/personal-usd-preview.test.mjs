import test from 'node:test';
import assert from 'node:assert/strict';
import { createSettlementPreview } from './preview.mjs';

test('Personal USD preview excludes maib', () => {
  const result = createSettlementPreview(null, {hideTon:true});
  assert.deepEqual(
    result.fiatExternalSnapshots.map(x=>x.provider),
    ['paypal']
  );
  assert.equal(result.paymentsEnabled,false);
});

test('Commercial preview retains existing providers', () => {
  const result = createSettlementPreview();
  assert.deepEqual(
    result.fiatExternalSnapshots.map(x=>x.provider),
    ['paypal','maib']
  );
  assert.equal(result.paymentsEnabled,false);
});
