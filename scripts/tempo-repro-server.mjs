// Local repro of the prod Tempo rail: same Mppx.create config as
// api/_lib/x402-tempo.mjs, wrapped in a tiny HTTP server. TEMPO_DEBUG=on
// prints the underlying verify failure.
import { Mppx, tempo, Store } from 'mppx/server';
import { createServer } from 'node:http';

const envKey = process.env.MPP_SECRET_KEY;
const RECIPIENT = '0xe30f9cf88d8Aa89b7265685318a7ab085D8e4b85';
const CURRENCY = '0x20c000000000000000000000b9537d11c60e8b50';

const rail = Mppx.create({
  secretKey: envKey,
  realm: 'sipiteno.com',
  store: Store.memory(),
  methods: [tempo.charge({ store: Store.memory() })],
});

async function charge(req) {
  return rail.charge({
    amount: '0.002',
    currency: CURRENCY,
    recipient: RECIPIENT,
  })(req);
}

const server = createServer(async (req, res) => {
  try {
    const url = 'http://127.0.0.1:8787' + req.url;
    const body = await new Promise(resolve => {
      let b = '';
      req.on('data', c => (b += c));
      req.on('end', () => resolve(b || undefined));
    });
    const request = new Request(url, { method: req.method, headers: { 'user-agent': req.headers['user-agent'] || 'x', ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}) }, body });
    const out = await charge(request);
    if (out.status === 402) {
      const headers = {};
      out.challenge.headers.forEach((v, k) => { headers[k] = v; });
      res.writeHead(402, headers);
      const cbody = await out.challenge.text();
      res.end(cbody);
    } else {
      const withReceipt = out.withReceipt(new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } }));
      res.writeHead(withReceipt.status, Object.fromEntries(withReceipt.headers));
      res.end(await withReceipt.text());
    }
  } catch (e) {
    console.error('server error:', e && e.message);
    res.writeHead(500); res.end(JSON.stringify({ error: String(e && e.message) }));
  }
});
server.listen(8787, () => console.log('repro server on :8787'));
