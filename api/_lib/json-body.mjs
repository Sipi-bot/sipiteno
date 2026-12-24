// Fail-closed JSON body parser for preview and paid POST endpoints.
export const MAX_JSON_BYTES = 1_000_000;

function byteLength(value) {
  if (value == null) return 0;
  if (Buffer.isBuffer(value)) return value.length;
  if (typeof value === "string") return Buffer.byteLength(value);
  try { return Buffer.byteLength(JSON.stringify(value)); } catch { return MAX_JSON_BYTES + 1; }
}

function headerLength(req) {
  const raw = req && req.headers && (req.headers["content-length"] || req.headers["Content-Length"]);
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

async function readStream(req, maxBytes) {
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
    setTimeout(() => done({ raw: Buffer.concat(chunks).toString("utf8") }), 3000);
  });
}

export async function parseJsonObjectBody(req, { maxBytes = MAX_JSON_BYTES, allowEmpty = true } = {}) {
  if (headerLength(req) > maxBytes) {
    return { ok: false, status: 413, error: "payload_too_large", hint: `JSON body must be <= ${maxBytes} bytes` };
  }

  let raw = req ? req.body : undefined;
  let fromStream = false;
  if (raw === undefined || raw === null || raw === "") {
    const streamed = await readStream(req, maxBytes);
    if (streamed.tooLarge) return { ok: false, status: 413, error: "payload_too_large", hint: `JSON body must be <= ${maxBytes} bytes` };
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
  return res.status(parsed.status).json({ error: parsed.error, hint: parsed.hint, charged: false });
}
