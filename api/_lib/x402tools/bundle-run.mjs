// Shared runner for outcome bundles. Sub-checks that time out or return
// unavailable never produce an APPROVED / allow decision.
import crypto from "node:crypto";

export function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(label || "timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function runSub(tool, query, deps, { timeoutMs = 12000, critical = false } = {}) {
  const valid = tool.validate(query);
  if (!valid.ok) return { status: "invalid", error: valid.error, hint: valid.hint, critical, result: null };
  try {
    const out = await withTimeout(
      tool.run(valid.value, deps),
      timeoutMs,
      tool.slug + "_timeout",
    );
    if (!out || out.ok !== true) {
      return { status: "unavailable", error: (out && out.error) || "unavailable", critical, result: out || null };
    }
    return { status: "ok", result: out.result, critical };
  } catch (e) {
    const msg = String((e && e.message) || e);
    return { status: /timeout/i.test(msg) ? "timeout" : "unavailable", error: msg.slice(0, 160), critical, result: null };
  }
}

export function signReceipt(payload, env = process.env) {
  const canonical = JSON.stringify(payload);
  const secret = String((env && (env.RECEIPT_HMAC_SECRET || env.STRIPE_WEBHOOK_SECRET)) || "").trim();
  const sha256 = crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
  if (!secret) {
    return { alg: "sha256", hash: sha256, note: "Integrity hash of the decision payload. Not a third-party identity attestation." };
  }
  const hmac = crypto.createHmac("sha256", secret).update(canonical, "utf8").digest("hex");
  return { alg: "hmac-sha256", hash: hmac, sha256, note: "HMAC of the decision payload using the server receipt secret." };
}

export function hostFromUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}
