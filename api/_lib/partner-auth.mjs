// Marketplace partner auth for compliance paid routes.
// Fail-closed: missing env disables that partner path; a presented but invalid
// RapidAPI secret is rejected. Secrets and raw keys are never logged.
import crypto from "node:crypto";
import { isCardComplianceSlug } from "./billing-config.mjs";
import { extractSipiKey, hashApiKey } from "./billing-keys.mjs";
import { getBillingStore } from "./billing-store.mjs";

const HASH_RE = /^[a-f0-9]{64}$/;

export function timingSafeEqualStr(a, b) {
  const left = Buffer.from(String(a ?? ""), "utf8");
  const right = Buffer.from(String(b ?? ""), "utf8");
  if (left.length !== right.length) {
    crypto.timingSafeEqual(left, left);
    return false;
  }
  return crypto.timingSafeEqual(left, right);
}

export function rapidApiSecret(env = process.env) {
  return String((env && env.RAPIDAPI_PROXY_SECRET) || "").trim();
}

export function partnerKeyHashes(env = process.env) {
  return String((env && env.PARTNER_KEYS) || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => HASH_RE.test(s));
}

export function extractBearer(req) {
  const h = req && req.headers ? (req.headers.authorization || req.headers.Authorization || "") : "";
  const m = String(h).match(/^Bearer\s+(\S+)/i);
  return m ? m[1].trim() : null;
}

export function extractRapidApiSecret(req) {
  if (!req || !req.headers) return "";
  return String(req.headers["x-rapidapi-proxy-secret"] || req.headers["X-RapidAPI-Proxy-Secret"] || "").trim();
}

function hashInList(hash, list) {
  const needle = Buffer.from(String(hash), "utf8");
  let hit = false;
  for (const item of list) {
    const cand = Buffer.from(String(item), "utf8");
    if (cand.length === needle.length && crypto.timingSafeEqual(cand, needle)) hit = true;
  }
  return hit;
}

export function partnerAuthConfigured(env = process.env) {
  return Boolean(rapidApiSecret(env) || partnerKeyHashes(env).length);
}

export async function resolvePartner({ req, env = process.env, deps = {} }) {
  const rapidSecret = rapidApiSecret(env);
  const presentedRapid = extractRapidApiSecret(req);
  if (presentedRapid) {
    if (!rapidSecret) {
      // Env missing: RapidAPI path disabled, request continues on the normal rails.
    } else if (timingSafeEqualStr(presentedRapid, rapidSecret)) {
      return { ok: true, partner: "rapidapi" };
    } else {
      return { ok: false, reject: true, error: "invalid_rapidapi_proxy_secret" };
    }
  }

  const bearer = extractBearer(req);
  if (!bearer) return { ok: false };

  const hashes = partnerKeyHashes(env);
  if (hashes.length) {
    const digest = hashApiKey(bearer);
    if (hashInList(digest, hashes)) return { ok: true, partner: "partner" };
  }

  const sipi = extractSipiKey(req);
  if (!sipi) return { ok: false };
  const store = getBillingStore(env, deps);
  if (!store) return { ok: false };
  let rec;
  try { rec = await store.getByHash(hashApiKey(sipi)); } catch { return { ok: false }; }
  if (!rec || rec.status !== "active" || rec.plan !== "partner") return { ok: false };
  if (Date.parse(rec.period_end) <= Date.now()) return { ok: false };
  if (!(rec.quota_remaining > 0)) return { ok: false };
  return { ok: true, partner: "apify", record: rec, store };
}

export function isPartnerComplianceSlug(slug) {
  return isCardComplianceSlug(slug);
}
