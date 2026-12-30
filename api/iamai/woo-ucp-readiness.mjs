// iamai.markets bypass route for one hero endpoint: woo-ucp-readiness.
// Buyer pays iamai via x402, iamai forwards signed call here, we verify
// HMAC (env IAMAI_SIGNING_SECRET) and return the same audit result as
// the paid route, without our own 402 wall. Unsigned or bad-signature
// calls get 401 and no work. Non-2xx means iamai does not charge buyer.
// Input: GET ?url=https://store.example/  or POST {"url":"..."}
import { verifyIamaiSignature } from "../_lib/iamai-signature.mjs";
import { wooUcpReadinessTool } from "../_lib/x402tools/woo-ucp-readiness.mjs";

export const config = { api: { bodyParser: false } };

async function readRawBody(req) {
  if (typeof req.rawBody === "string") return req.rawBody;
  if (req.body !== undefined && req.body !== null && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return JSON.stringify(req.body);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > 64 * 1024) throw new Error("body_too_large");
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function send(res, status, body) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.status(status).json(body);
}

export default async function handler(req, res, deps = {}) {
  const method = String(req.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "POST") {
    return send(res, 405, { ok: false, error: "method_not_allowed" });
  }
  let rawBody = "";
  try {
    rawBody = method === "POST" ? await readRawBody(req) : "";
  } catch {
    return send(res, 413, { ok: false, error: "body_too_large" });
  }
  const urlObj = new URL(req.url || "/api/iamai/woo-ucp-readiness", "https://sipiteno.com");
  const pathAndQuery = `${urlObj.pathname}${urlObj.search}`;
  const secret = deps.secret ?? process.env.IAMAI_SIGNING_SECRET;
  const verified = verifyIamaiSignature({
    headers: req.headers,
    method,
    pathAndQuery,
    rawBody,
    secret,
    nowSeconds: deps.nowSeconds,
  });
  if (!verified.ok) {
    const status = verified.error === "secret_not_configured" ? 503 : 401;
    return send(res, status, { ok: false, error: verified.error });
  }
  let inputUrl = urlObj.searchParams.get("url") || (req.query && req.query.url) || "";
  if (!inputUrl && rawBody) {
    try {
      inputUrl = JSON.parse(rawBody).url || "";
    } catch {
      return send(res, 400, { ok: false, error: "invalid_json_body" });
    }
  }
  const tool = deps.tool || wooUcpReadinessTool;
  const validation = typeof tool.validate === "function" ? tool.validate({ url: inputUrl }) : null;
  if (validation && validation.ok === false) {
    return send(res, 400, { ok: false, error: validation.error || "invalid_url", detail: validation.detail || null });
  }
  if (!inputUrl) return send(res, 400, { ok: false, error: "url_required" });
  const cleanUrl = (validation && validation.value && validation.value.url) || inputUrl;
  const out = await tool.run({ url: cleanUrl }, deps);
  if (!out || out.ok !== true) {
    const status = Number(out && out.status) >= 400 && Number(out.status) < 600 ? Number(out.status) : 424;
    return send(res, status, { ok: false, error: (out && out.error) || "check_failed", detail: (out && out.detail) || null });
  }
  return send(res, 200, {
    ok: true,
    tool: "woo-ucp-readiness",
    channel: "iamai.markets",
    price_usd: "0.03",
    price_note: "price before any tax that may apply",
    ...out.result,
  });
}
