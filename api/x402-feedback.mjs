// Global agent-feedback endpoint for every Sipi x402 API.
// Free, unauthenticated, GET or POST. Linked from every paid challenge,
// every successful/preview response body, the x402 manifest, and llms.txt.
// Feedback lands in sales@sipiteno.com via Resend. Rate-limited per IP.
// Required env: RESEND_API_KEY (already configured for api/contact.js).

const MAX = { tool: 80, verdict: 20, message: 2000, contact: 200, want: 2000, would_pay: 40, url: 200 };
const ipHits = new Map(); // serverless-instance-local rate limit; soft defense only
const RATE_LIMIT = 8;     // hits per 10 min per IP per instance
const WINDOW_MS = 10 * 60 * 1000;

function rateLimited(ip) {
  const now = Date.now();
  const arr = (ipHits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  if (arr.length >= RATE_LIMIT) { ipHits.set(ip, arr); return true; }
  arr.push(now);
  ipHits.set(ip, arr);
  if (ipHits.size > 5000) ipHits.clear();
  return false;
}

const VERDICTS = new Set(['good', 'bad', 'idea', 'other']);

function collect(req) {
  const body = req.body && typeof req.body === 'object' ? req.body : (() => { try { return JSON.parse(req.body || '{}'); } catch { return {}; } })();
  const src = { ...body };
  for (const [k, v] of Object.entries(req.query || {})) if (!(k in src)) src[k] = v;
  const field = (n) => String(src[n] ?? '').trim().slice(0, MAX[n]);
  return {
    tool: field('tool'),
    verdict: field('verdict').toLowerCase() || 'other',
    message: field('message'),
    contact: field('contact'),
    want: field('want'),
    would_pay: field('would_pay'),
    url: field('url'),
    honeypot: field('honeypot'),
  };
}

async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('X-API-Feedback', 'https://sipiteno.com/api/x402-feedback');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'method_not_allowed', hint: 'GET or POST /api/x402-feedback?tool=<tool>&verdict=good|bad|idea&message=<text>&contact=<email-or-handle>&want=<what-else>&would_pay=<amount>' });
  }
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (rateLimited(ip)) {
    return res.status(429).json({ error: 'rate_limited', hint: 'try again later' });
  }
  const fb = collect(req);
  if (fb.honeypot) return res.status(200).json({ ok: true }); // bots only
  if (!fb.message || fb.message.length < 3) {
    return res.status(400).json({
      error: 'message_required',
      hint: 'tell us in message= what worked, what broke, or what you wish existed',
      params: { tool: 'tool slug, optional', verdict: 'good | bad | idea | other', message: 'required', contact: 'email or handle, optional', want: 'what else you would like, optional', would_pay: 'how much you would pay for that, optional', url: 'the request url, optional' },
    });
  }
  if (!VERDICTS.has(fb.verdict)) fb.verdict = 'other';

  const key = process.env.RESEND_API_KEY;
  let delivered = false;
  if (key) {
    const lines = [
      `Tool: ${fb.tool || '(none)'}`,
      `Verdict: ${fb.verdict}`,
      `Message: ${fb.message}`,
      `Want: ${fb.want || '(none)'}`,
      `Would pay: ${fb.would_pay || '(not stated)'}`,
      `Contact: ${fb.contact || '(none)'}`,
      `Request URL: ${fb.url || '(none)'}`,
      `IP: ${ip}`,
      `UA: ${String(req.headers['user-agent'] || '').slice(0, 150)}`,
      `Time: ${new Date().toISOString()}`,
    ];
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.CONTACT_FROM || 'Sipi Agent Feedback <feedback@sipiteno.com>',
          to: ['sales@sipiteno.com'],
          subject: `[agent-feedback] ${fb.tool || 'general'}: ${fb.verdict}`,
          text: lines.join('\n'),
        }),
        signal: AbortSignal.timeout(20000),
      });
      delivered = r.ok;
    } catch { delivered = false; }
  }
  return res.status(200).json({
    ok: true,
    delivered,
    thanks: 'feedback recorded - it shapes pricing, quality and the next tools we build',
    next: 'want a new endpoint? add want=<description>&would_pay=<amount per call or month>',
  });
}

export default handler;
