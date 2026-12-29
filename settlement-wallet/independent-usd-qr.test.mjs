import test from 'node:test';
import assert from 'node:assert/strict';
import { createUsdQrRequest } from './independent-usd-qr.mjs';

test('USD request does not credit funds', () => {
    const request = createUsdQrRequest();
    assert.equal(request.currency, 'USD');
    assert.equal(request.amountMinor, 1000);
    assert.equal(request.paymentConfirmed, false);
    assert.equal(request.fundsCredited, false);
    assert.equal(request.status, 'awaiting_settlement_channel');
});

test('USD requests have unique identifiers', () => {
    assert.notEqual(
        createUsdQrRequest().requestId,
        createUsdQrRequest().requestId
    );
});
