// Email Send: paid one-off transactional email relay for AI agents, backed by Resend
// (sipiteno.com is a verified Resend sender domain; key from env).
//
// Abuse guardrails (this relays from a real reputation domain, so limits are hard):
//  - one recipient per call, no CC/BCC API, reply_to optional
//  - per-wallet daily cap (env EMAIL_SEND_DAILY_CAP, default 10) and a cool-down
//    between sends from the same wallet; counters are in-memory per instance
//  - fixed From (agent@sipiteno.com), sent only to the caller-specified recipient
//  - plain text only, size limits, no HTML, no attachments, no unsubscribe flows
//  - basic spam-blast heuristics: mass-mailer vocabulary and link spam rejected
//  - charged only when Resend accepts the send (202 with an id)

import { recordEmailDelivery } from "../email-relay-log.mjs";

const NOTE =
  "One recipient per call, plain text only. No copy is kept in the relay owner's mailbox. Our application logs hold only content-free delivery and payment metadata, but GET request parameters (recipient, subject, body) can appear in our hosting provider's request logs. Daily limit applies per payer wallet.";
const FROM = "Sipi Agent Relay <agent@sipiteno.com>";
const MAX_TEXT = 10000;
const MAX_SUBJECT = 200;
const COOLDOWN_MS = 60_000;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const counters = new Map(); // wallet -> { day, count, lastSend }
const dayKey = () => new Date().toISOString().slice(0, 10);

const SPAM_PATTERNS = [
  /act\s+now/i, /limited\s+time\s+offer/i, /click\s+here\s+to\s+win/i,
  /earn\s+\$?\d+[,\d]*\s*(per\s+day|weekly|daily)/i, /guaranteed\s+income/i,
  /100%\s+free/i, /risk[-\s]?free\s+investment/i, /crypto\s+giveaway/i,
  /https?:\/\/[^\s]+(?:\s+https?:\/\/[^\s]+){3,}/, // 4+ links = blast
];

function walletState(wallet) {
  const key = wallet || "unknown";
  const today = dayKey();
  let st = counters.get(key);
  if (!st || st.day !== today) {
    st = { day: today, count: 0, lastSend: 0 };
    counters.set(key, st);
  }
  return st;
}

export const emailSendTool = {
  slug: "email-send",
  path: "/api/x402/email-send",
  priceAtomic: 10000,
  priceLabel: "0.01",
  sideEffects: true, // preview must validate only: a paid call sends a real e-mail
  serviceName: "Sipiteno Email Send",
  tags: ["email", "send", "transactional", "smtp-relay", "notifications", "agents"],
  description:
    "Use when your agent must send one transactional email from a verified domain. Send one transactional e-mail: plain text to one recipient, reply_to supported. No copy is kept in the relay owner's mailbox. Our application logs hold only content-free delivery and payment metadata, but GET request parameters (recipient, subject, body) can appear in our hosting provider's request logs. Daily limit per payer wallet; spam is screened. Charged only when the relay accepts the message. $0.01 USDC on Base.",
  params: {
    to: { description: "One recipient e-mail address" },
    subject: { description: "Subject line, 1-200 chars" },
    text: { description: "Plain text body, 1-10000 chars, URL-encoded" },
    reply_to: { description: "Optional Reply-To e-mail address" },
  },
  required: ["to", "subject", "text"],
  exampleQuery: { to: "jane@example.com", subject: "Invoice 2026-041", text: "Hi Jane, attached summary..." },
  outputSchema: {
    type: "object",
    properties: { sent: { type: "boolean" }, email_id: { type: "string" }, to: { type: "string" } },
    required: ["sent"],
  },
  outputExample: {
    sent: true,
    email_id: "4ef9a417-02e9-4d39-ad75-9611e0fcc33c",
    to: "jane@example.com",
    from: "Sipi Agent Relay <agent@sipiteno.com>",
    note: NOTE,
  },
  validate(q) {
    const to = String(q.to ?? "").trim();
    const subject = String(q.subject ?? "").trim();
    const text = String(q.text ?? "");
    const replyTo = String(q.reply_to ?? "").trim();
    if (!EMAIL_RE.test(to)) return { ok: false, error: "invalid_to", hint: "one valid e-mail address" };
    if (subject.length < 1 || subject.length > MAX_SUBJECT) return { ok: false, error: "invalid_subject", hint: `1..${MAX_SUBJECT} chars` };
    if (text.length < 1 || text.length > MAX_TEXT) return { ok: false, error: "invalid_text", hint: `1..${MAX_TEXT} chars of plain text` };
    if (replyTo && !EMAIL_RE.test(replyTo)) return { ok: false, error: "invalid_reply_to", hint: "one valid e-mail address" };
    for (const p of SPAM_PATTERNS) {
      if (p.test(text) || p.test(subject)) return { ok: false, error: "content_rejected", hint: "mass-mail or spam patterns are blocked; transactional e-mail only" };
    }
    return { ok: true, value: { to, subject, text, replyTo } };
  },
  async run({ to, subject, text, replyTo }, { fetch: fetchImpl, wallet }) {
    const st = walletState(wallet);
    const cap = Number(process.env.EMAIL_SEND_DAILY_CAP || 10);
    if (st.count >= cap) {
      return { ok: false, status: 429, error: "daily_limit_reached", note: `daily cap ${cap} sends per wallet reached; no payment was taken`, retry_after: "tomorrow UTC" };
    }
    if (Date.now() - st.lastSend < COOLDOWN_MS) {
      return { ok: false, status: 429, error: "cooldown", note: "one send per minute per wallet; no payment was taken", retry_after_seconds: 60 };
    }
    const key = process.env.RESEND_API_KEY || "";
    if (!key) return { ok: false, status: 502, error: "backend_not_configured", note: "no payment was taken" };
    const payload = {
      from: FROM,
      to: [to],
      subject,
      text,
    };
    if (replyTo) payload.reply_to = replyTo;
    let res;
    try {
      res = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000),
      });
    } catch (e) {
      return { ok: false, status: 502, error: "relay_unreachable", note: "the mail relay could not be reached, so no payment was taken", details: "relay_unreachable" };
    }
    const body = await res.json().catch(() => ({}));
    if (res.status !== 200 && res.status !== 202) {
      return { ok: false, status: 502, error: "relay_rejected", note: "the relay refused the message, so no payment was taken", details: "relay_rejected" };
    }
    st.count += 1;
    st.lastSend = Date.now();
    return {
      ok: true,
      result: {
        sent: true,
        email_id: body.id ?? null,
        to,
        reply_to: replyTo || null,
        from: FROM,
        wallet_daily_count: st.count,
        wallet_daily_cap: cap,
        note: NOTE,
      },
    };
  },
};

// Log only content-free metadata for every invocation, including failures.
const runEmailSend = emailSendTool.run;
emailSendTool.run = async function (input, deps) {
  let out;
  try {
    out = await runEmailSend.call(this, input, deps);
  } catch {
    recordEmailDelivery(input && input.to, "email_send_error");
    throw new Error("email_send_error");
  }
  recordEmailDelivery(input && input.to, out && out.ok ? "accepted" : out && out.error);
  return out;
};
