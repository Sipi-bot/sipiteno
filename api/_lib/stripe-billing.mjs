// Stripe REST helpers for card subscriptions. No Stripe SDK: form-encoded fetch
// keeps the serverless bundle small and lets tests mock fetch.
import crypto from "node:crypto";
import { stripeEnv, planById, prepaidPackById, prepaidPriceId, PUBLIC_ORIGIN } from "./billing-config.mjs";

const STRIPE_API = "https://api.stripe.com/v1";

export function verifyStripeSignature(rawBody, header, secret, { now = Date.now(), toleranceSec = 300 } = {}) {
  const payload = typeof rawBody === "string" ? rawBody : Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : "";
  const hdr = String(header || "");
  const sec = String(secret || "");
  if (!payload || !hdr || !sec) return { ok: false, error: "missing_signature" };
  const parts = Object.create(null);
  for (const item of hdr.split(",")) {
    const i = item.indexOf("=");
    if (i < 1) continue;
    const k = item.slice(0, i).trim();
    const v = item.slice(i + 1).trim();
    if (!parts[k]) parts[k] = [];
    parts[k].push(v);
  }
  const timestamp = parts.t && parts.t[0];
  const signatures = parts.v1 || [];
  if (!timestamp || !signatures.length) return { ok: false, error: "malformed_signature" };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return { ok: false, error: "malformed_signature" };
  if (Math.abs(now / 1000 - ts) > toleranceSec) return { ok: false, error: "timestamp_out_of_tolerance" };
  const expected = crypto.createHmac("sha256", sec).update(`${timestamp}.${payload}`, "utf8").digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");
  const match = signatures.some((sig) => {
    const got = Buffer.from(String(sig), "utf8");
    return got.length === expectedBuf.length && crypto.timingSafeEqual(got, expectedBuf);
  });
  if (!match) return { ok: false, error: "invalid_signature" };
  return { ok: true };
}

export function signStripePayload(rawBody, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const v1 = crypto.createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex");
  return `t=${timestamp},v1=${v1}`;
}

function encodeForm(fields, prefix = "") {
  const out = [];
  for (const [k, v] of Object.entries(fields)) {
    if (v == null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (item && typeof item === "object") out.push(...encodeForm(item, `${key}[${i}]`));
        else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(item))}`);
      });
    } else if (typeof v === "object") {
      out.push(...encodeForm(v, key));
    } else {
      out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
    }
  }
  return out;
}

export async function stripeRequest(method, path, { env = process.env, fetch: fetchImpl = fetch, body } = {}) {
  const secret = stripeEnv(env).secret;
  if (!secret) return { ok: false, status: 503, error: "billing_not_configured" };
  const headers = {
    Authorization: "Bearer " + secret,
    Accept: "application/json",
  };
  let payload;
  if (body) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    payload = encodeForm(body).join("&");
  }
  try {
    const res = await fetchImpl(STRIPE_API + path, {
      method,
      headers,
      body: payload,
      signal: AbortSignal.timeout(5000),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = { error: { message: text.slice(0, 200) } }; }
    if (!res.ok) {
      return { ok: false, status: res.status, error: (json && json.error && json.error.message) || "stripe_error", detail: json };
    }
    return { ok: true, status: res.status, data: json };
  } catch (e) {
    return { ok: false, status: 502, error: "stripe_unavailable", detail: String((e && e.message) || e).slice(0, 160) };
  }
}

export async function createCheckoutSession({ plan, env = process.env, fetch: fetchImpl = fetch, origin = PUBLIC_ORIGIN } = {}) {
  const p = planById(plan);
  if (!p || p.id === "partner") return { ok: false, status: 400, error: "invalid_plan", hint: "plan must be starter, pro, or all_access_annual" };
  const prices = stripeEnv(env);
  const price = p.id === "pro" ? prices.pro : p.id === "all_access_annual" ? prices.all_access_annual : prices.starter;
  if (!price) return { ok: false, status: 503, error: "billing_not_configured" };
  const success = `${origin}/billing/success?session_id={CHECKOUT_SESSION_ID}`;
  const cancel = `${origin}/pricing`;
  return stripeRequest("POST", "/checkout/sessions", {
    env,
    fetch: fetchImpl,
    body: {
      mode: "subscription",
      success_url: success,
      cancel_url: cancel,
      client_reference_id: p.id,
      "line_items": [{ price, quantity: 1 }],
      metadata: { plan: p.id },
      subscription_data: { metadata: { plan: p.id } },
    },
  });
}

export async function createPrepaidCheckoutSession({ plan, env = process.env, fetch: fetchImpl = fetch, origin = PUBLIC_ORIGIN } = {}) {
  const pack = prepaidPackById(plan);
  if (!pack) return { ok: false, status: 400, error: "invalid_plan", hint: "plan must be prepaid_10, prepaid_29, or credits_49" };
  const price = prepaidPriceId(pack, env);
  if (!stripeEnv(env).secret || !price) return { ok: false, status: 503, error: "billing_not_configured" };
  const success = `${origin}/billing/success?session_id={CHECKOUT_SESSION_ID}`;
  const cancel = `${origin}/pricing`;
  return stripeRequest("POST", "/checkout/sessions", {
    env,
    fetch: fetchImpl,
    body: {
      mode: "payment",
      success_url: success,
      cancel_url: cancel,
      client_reference_id: pack.id,
      "line_items": [{ price, quantity: 1 }],
      metadata: { plan: pack.id, plan_type: pack.billing_mode === "calls" ? "prepaid_calls" : "prepaid" },
    },
  });
}

export async function retrieveCheckoutSession(sessionId, { env = process.env, fetch: fetchImpl = fetch } = {}) {
  const id = String(sessionId || "").trim();
  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) return { ok: false, status: 400, error: "invalid_session_id" };
  return stripeRequest("GET", "/checkout/sessions/" + encodeURIComponent(id) + "?expand[]=subscription", { env, fetch: fetchImpl });
}

export async function retrieveSubscription(subId, { env = process.env, fetch: fetchImpl = fetch } = {}) {
  const id = String(subId || "").trim();
  if (!id) return { ok: false, status: 400, error: "invalid_subscription" };
  return stripeRequest("GET", "/subscriptions/" + encodeURIComponent(id), { env, fetch: fetchImpl });
}

export async function readRawBody(req, { maxBytes = 1_000_000 } = {}) {
  if (!req) return "";
  if (typeof req.rawBody === "string") return req.rawBody;
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody.toString("utf8");
  if (typeof req.body === "string") return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString("utf8");
  if (typeof req.on !== "function") {
    if (req.body && typeof req.body === "object") return JSON.stringify(req.body);
    return "";
  }
  return await new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    req.on("data", (c) => {
      const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
      size += buf.length;
      if (size > maxBytes) { done(""); try { req.destroy?.(); } catch { /* ignore */ } return; }
      chunks.push(buf);
    });
    req.on("end", () => done(Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => done(""));
    setTimeout(() => done(Buffer.concat(chunks).toString("utf8")), 4000);
  });
}
