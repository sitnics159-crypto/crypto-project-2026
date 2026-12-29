import QRCode from 'qrcode';

export async function renderUsdQr(canvas, paymentUrl) {
    const url = new URL(paymentUrl);
    if (url.protocol !== 'https:' || url.username || url.password) {
        throw new Error('USD_PAYMENT_URL_INVALID');
    }
    await QRCode.toCanvas(canvas, url.href, {
        width: 320,
        margin: 4,
        errorCorrectionLevel: 'M'
    });
}

export async function renderUsdRequestQr(canvas, request) {
    if (request.currency !== 'USD' ||
        request.amountMinor !== 1000 ||
        request.paymentConfirmed !== false ||
        request.fundsCredited !== false ||
        request.status !== 'awaiting_settlement_channel' ||
        !/^[a-f0-9-]{36}$/i.test(request.requestId)) {
        throw Error('Invalid USD request');
    }

    const payload = JSON.stringify({
        wallet: 'CryptoS Wallet2027',
        type: 'internal_usd_request',
        requestId: request.requestId,
        currency: 'USD',
        amountMinor: 1000,
        payable: false
    });

    await QRCode.toCanvas(canvas, payload, {
        width: 320,
        margin: 4,
        errorCorrectionLevel: 'M'
    });
}
