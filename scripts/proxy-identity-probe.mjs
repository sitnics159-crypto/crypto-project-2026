// Standalone diagnostic only; never mount on the production API.
import { createServer } from 'node:http';
import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
const secret = process.env.PROXY_PROBE_SECRET;
if (!secret || secret.length < 32) throw new Error('Set a dedicated probe secret');
const salt = randomBytes(32);
const digest = value => typeof value === 'string' ? createHmac('sha256', salt).update(value).digest('hex') : null;
createServer((req,res) => {
  const auth = Buffer.from(req.headers.authorization || '');
  const expected = Buffer.from('Bearer ' + secret);
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'GET' || req.url !== '/probe' || auth.length !== expected.length || !timingSafeEqual(auth,expected)) {
    res.writeHead(404).end(); return;
  }
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({
    peer: digest(req.socket.remoteAddress),
    forwarded: typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',').map(v=>digest(v.trim())) : [],
    cloudflare: digest(req.headers['cf-connecting-ip']),
    real: digest(req.headers['x-real-ip'])
  }));
}).listen(Number(process.env.PORT || 8788), process.env.HOST || '127.0.0.1');
