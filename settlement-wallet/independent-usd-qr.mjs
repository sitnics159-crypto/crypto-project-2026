import { randomUUID } from 'node:crypto';

export function createUsdQrRequest() {
    return {
        requestId: randomUUID(),
        currency: 'USD',
        amountMinor: 1000,
        status: 'awaiting_settlement_channel',
        paymentConfirmed: false,
        fundsCredited: false
    };
}
