import { createHmac, timingSafeEqual } from 'node:crypto';

export function createTestCheckout({secretKey, enabled=false, fetcher=fetch}={}) {
  if (enabled !== true || typeof secretKey !== 'string' || !/^sk_test_[A-Za-z0-9]+$/.test(secretKey)) throw new Error('Test checkout disabled');
  return async ({orderId, priceId}) => {
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(orderId) || !/^price_[a-zA-Z0-9]+$/.test(priceId)) throw new Error('Invalid order');
    // Both identifiers must originate from a durable server-side order and trusted catalog.
    const body=new URLSearchParams({mode:'subscription','line_items[0][price]':priceId,'line_items[0][quantity]':'1',client_reference_id:orderId,success_url:'https://sitnics159-crypto.github.io/crypto-project-2026/',cancel_url:'https://sitnics159-crypto.github.io/crypto-project-2026/'});
    const response=await fetcher('https://api.stripe.com/v1/checkout/sessions',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+secretKey,'Idempotency-Key':'checkout-test-'+orderId,'Content-Type':'application/x-www-form-urlencoded'},body,signal:AbortSignal.timeout(10000)});
    if(!response.ok) throw new Error('Checkout unavailable');
    const session=await response.json();
    if(session.livemode!==false || typeof session.id!=='string' || !session.id.startsWith('cs_test_')) throw new Error('Unexpected checkout mode');
    return {id:session.id,url:session.url};
  };
}

export function verifyTestWebhook(raw, header, secret, now=Date.now()) {
  if(!Buffer.isBuffer(raw)||raw.length>262144||typeof header!=='string'||header.length>4096||typeof secret!=='string'||!secret.startsWith('whsec_')) throw new Error('Invalid webhook');
  const parts=header.split(',').map(x=>x.split('='));
  const times=parts.filter(x=>x[0]==='t');
  if(times.length!==1||!/^\d{1,12}$/.test(times[0][1])) throw new Error('Invalid timestamp');
  const t=times[0][1];
  if(!Number.isFinite(now)||Math.abs(now/1000-Number(t))>300) throw new Error('Expired webhook');
  const expected=createHmac('sha256',secret).update(t+'.').update(raw).digest();
  const valid=parts.some(([k,v])=>k==='v1'&&/^[a-f0-9]{64}$/i.test(v)&&timingSafeEqual(expected,Buffer.from(v,'hex')));
  if(!valid) throw new Error('Invalid signature');
  const event=JSON.parse(raw.toString('utf8'));
  if(event.livemode!==false||typeof event.id!=='string'||!event.id.startsWith('evt_')) throw new Error('Unexpected event mode');
  return event;
}
