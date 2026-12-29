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
