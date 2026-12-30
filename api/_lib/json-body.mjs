// Fail-closed JSON body parser for preview and paid POST endpoints.
export const MAX_JSON_BYTES = 1_000_000;
// Unpaid probes must see a 402 in about a second once the body is readable.
// A declared HTTP/1.1 body that never finishes does not reach this parser on
// Vercel: the platform waits for the body before middleware or the function.
export const DEFAULT_BODY_WAIT_MS = 800;

function byteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (typeof value === "string") return Buffer.byteLength(value);
  try { return Buffer.byteLength(JSON.stringify(value)); } catch { return MAX_JSON_BYTES + 1; }
}

function headerValue(req, name) {
  if (!req || !req.headers) return "";
  const raw = req.headers[name] || req.headers[name.toLowerCase()] || req.headers[name.toUpperCase()];
  return raw == null ? "" : String(raw);
}

function headerLength(req) {
  const n = Number(headerValue(req, "content-length"));
  return Number.isFinite(n) ? n : 0;
}

function declaredBody(req) {
  const te = headerValue(req, "transfer-encoding").toLowerCase();
  if (te.includes("chunked")) return true;
  const raw = headerValue(req, "content-length");
  if (raw === "") return false;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0;
}

async function readStream(req, maxBytes, waitMs) {
  if (!req || typeof req.on !== "function") return { empty: true, raw: "" };
  return await new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };
    req.on("data", (c) => {
      const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
      size += buf.length;
      if (size > maxBytes) {
        done({ tooLarge: true });
        try { req.destroy?.(); } catch { /* ignore */ }
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => done({ raw: Buffer.concat(chunks).toString("utf8") }));
    req.on("error", () => done({ raw: "", error: true }));
    setTimeout(() => done({ raw: Buffer.concat(chunks).toString("utf8"), timedOut: true }), waitMs);
  });
}

export async function parseJsonObjectBody(req, { maxBytes = MAX_JSON_BYTES, allowEmpty = true, waitMs = DEFAULT_BODY_WAIT_MS } = {}) {
  if (headerLength(req) > maxBytes) {
    return { ok: false, status: 413, error: "payload_too_large", hint: `JSON body must be <= ${maxBytes} bytes` };
  }

  let raw;
  try {
    raw = req ? req.body : undefined;
  } catch {
    // Vercel lazily parses JSON and throws on malformed bodies before the handler
    // can return a structured 400. Catch that and answer with JSON, never an empty body.
    return { ok: false, status: 400, error: "invalid_json", hint: "body must be valid JSON" };
  }
  let fromStream = false;
  if (raw === undefined || raw === null || raw === "") {
    if (!declaredBody(req) && !(req && typeof req.on === "function" && req.readable)) {
      if (allowEmpty) return { ok: true, empty: true, value: {} };
      return { ok: false, status: 400, error: "invalid_body", hint: "JSON object body required" };
    }
    const streamed = await readStream(req, maxBytes, waitMs);
    if (streamed.tooLarge) return { ok: false, status: 413, error: "payload_too_large", hint: `JSON body must be <= ${maxBytes} bytes` };
    if (streamed.timedOut && !streamed.raw) {
      // No bytes arrived: treat as an empty probe body so unpaid POSTs can 402
      // instead of hanging. Paid calls then fail validation with charged:false.
      if (allowEmpty) return { ok: true, empty: true, value: {}, timedOut: true };
      return { ok: false, status: 400, error: "body_timeout", hint: "JSON body did not arrive in time; retry with a complete body" };
    }
    if (streamed.raw) {
      raw = streamed.raw;
      fromStream = true;
    }
  }

  if (raw === undefined || raw === null || raw === "") {
    if (allowEmpty) return { ok: true, empty: true, value: {} };
    return { ok: false, status: 400, error: "invalid_body", hint: "JSON object body required" };
  }

  if (byteLength(raw) > maxBytes) {
    return { ok: false, status: 413, error: "payload_too_large", hint: `JSON body must be <= ${maxBytes} bytes` };
  }

  let parsed = raw;
  if (Buffer.isBuffer(raw)) {
    try { parsed = JSON.parse(raw.toString("utf8")); }
    catch { return { ok: false, status: 400, error: "invalid_json", hint: "body must be valid JSON" }; }
  } else if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (allowEmpty) return { ok: true, empty: true, value: {} };
      return { ok: false, status: 400, error: "invalid_body", hint: "JSON object body required" };
    }
    try { parsed = JSON.parse(trimmed); }
    catch { return { ok: false, status: 400, error: "invalid_json", hint: "body must be valid JSON" }; }
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, status: 400, error: "invalid_body", hint: "JSON body must be an object" };
  }
  return { ok: true, empty: false, value: parsed, fromStream };
}

export function sendJsonError(res, parsed) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
  return res.status(parsed.status).json({ ok: false, error: parsed.error, hint: parsed.hint, charged: false });
}
