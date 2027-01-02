// list402 shared engine: preflight a seller's x402 host, prove
// ownership, then submit the service to the free API-only
// catalogs that accept third-party registration on the owner's
// behalf. Spec: openbot-fleet/requests/list402-spec.md.
// Rules baked in: no charge when preflight fails or ownership
// is unproven; no Bazaar self-buy trigger; no signing for the
// seller (x402scan SIWX payload is returned unsigned); every
// probe and submission sends UA
// "list402 (Sipiteno Ltd; sales@sipiteno.com)".

import crypto from "node:crypto";
// SSRF guard (2 Jan 2027 API quality sweep): the seller URL is buyer input.
import { guardedFetch } from "./ssrf-guard.mjs";

export const UA = "list402 (Sipiteno Ltd; sales@sipiteno.com)";

async function safeJson(r) { try { return await r.json(); } catch { return null; } }
function snippet(j) { try { return JSON.stringify(j).slice(0, 160); } catch { return ""; } }

export const CATALOGS = [
  {
    id: "x402dash",
    terms_ok: true,
    terms_note: "open registry, verified with own endpoints 11 Dec",
    submit: async (svc) => {
      const r = await fetch("https://api.x402dash.com/v1/register", {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": "application/json" },
        body: JSON.stringify({ url: svc.url, name: svc.name, description: svc.description, category: svc.category || "data", tags: ["x402"] }),
        signal: AbortSignal.timeout(5000),
      });
      const j = await safeJson(r);
      return { status: r.status, ok: r.status === 201 ? true : r.status === 429 ? "queued" : false, id: j && (j.id || j.endpoint_id), detail: snippet(j) };
    },
  },
  {
    id: "402directory",
    terms_ok: true,
    terms_note: "open submissions API, verified schema 11 Dec",
    submit: async (svc) => {
      const r = await fetch("https://402directory.com/api/submissions", {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: svc.url, name: svc.name, description: String(svc.description || "").slice(0, 290),
          method: svc.method || "GET", provider_name: svc.provider || "list402 seller",
          category: svc.category || "Utilities", contact_email: svc.contact,
          price_usdc: svc.price_usdc ?? 0.002, chain: "base", protocol: "x402",
        }),
        signal: AbortSignal.timeout(5000),
      });
      const j = await safeJson(r);
      return { status: r.status, ok: r.status === 201 ? true : r.status === 429 ? "queued" : false, id: j && j.id, detail: snippet(j) };
    },
  },
  // Terms not re-read for third-party submission: report honestly, never submit silently.
  { id: "402index", terms_ok: false, terms_note: "terms not re-verified for third-party submission; not submitted in v1" },
  { id: "sml-directory", terms_ok: false, terms_note: "terms not re-verified; not submitted in v1" },
  { id: "hive402", terms_ok: false, terms_note: "terms not re-verified; not submitted in v1" },
  { id: "x402-list", terms_ok: false, terms_note: "human-reviewed, terms not re-verified; not submitted in v1" },
];

function normUrl(raw) {
  try {
    const u = new URL(String(raw));
    if (!/^https?:$/.test(u.protocol)) return null;
    if (!u.hostname.includes(".")) return null;
    return u;
  } catch { return null; }
}

async function fetchText(url) {
  const r = await guardedFetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(5000) });
  const text = await r.text().catch(() => "");
  return { status: r.status, text: String(text).slice(0, 100000), headers: r.headers };
}

// Preflight: the launch-kit checks as pass/fail with a fix line.
export async function preflight(rawUrl) {
  const checks = [];
  const u = normUrl(rawUrl);
  if (!u) return { ok: false, ready_for_list402: false, error: "bad_url", checks };

  let first;
  try { first = await fetchText(u.toString()); }
  catch (e) { first = { status: 0, text: "", headers: new Headers(), err: String(e).slice(0, 120) }; }

  const c1 = first.status === 402;
  checks.push({ check: "route_answers_402", pass: c1, got: first.status, fix: c1 ? null : `The paid route must answer HTTP 402 with the payment challenge. Got ${first.status}${first.err ? " (" + first.err + ")" : ""}.` });

  const hdr = first.headers && first.headers.get("payment-required");
  let bodyChallenge = false;
  try { const j = JSON.parse(first.text); bodyChallenge = Boolean(j && (j.accepts || j.x402Version || j.error === "Payment required")); }
  catch { bodyChallenge = /payment[- ]required|"accepts"|"x402Version"/i.test(first.text); }
  const c2 = Boolean(hdr || bodyChallenge);
  checks.push({ check: "challenge_discoverable", pass: c2, via: hdr ? "header" : bodyChallenge ? "body" : "none", fix: c2 ? null : "Serve the 402 challenge in a PAYMENT-REQUIRED header (base64 JSON) and a JSON body with accepts/x402Version." });

  const markers = (first.text.match(/x402Version/g) || []).length;
  const c3 = markers <= 1;
  checks.push({ check: "no_duplicate_challenge", pass: c3, markers, fix: c3 ? null : "Body carries more than one x402Version marker; emit exactly one challenge." });

  let disc = false, via = "";
  for (const p of ["/.well-known/x402-402", "/.well-known/x402", "/openapi.json"]) {
    try {
      const r = await fetchText(u.origin + p);
      if (r.status === 200 && (/x-payment|accepts|x402Version/i.test(r.text) || p === "/.well-known/x402-402")) { disc = true; via = p; break; }
    } catch { /* keep probing */ }
  }
  checks.push({ check: "discovery_listed", pass: disc, via: via || null, fix: disc ? null : "Serve /.well-known/x402-402 or an openapi.json with x-payment info so catalogs can index you." });

  return {
    ok: checks.every((c) => c.pass),
    ready_for_list402: checks.slice(0, 3).every((c) => c.pass),
    host: u.host,
    url: u.toString(),
    origin: u.origin,
    checks,
    ownership: { how: "serve the exact line " + tokenFor(u.host) + " at " + u.origin + "/.well-known/list402.txt" },
  };
}

// Ownership proof v1: a token file on the seller's host.
export function tokenFor(host) { return `list402-ok:${host}`; }

export async function proveOwnership(origin, host) {
  try {
    const r = await fetchText(`${origin}/.well-known/list402.txt`);
    const want = tokenFor(host);
    const ok = r.status === 200 && r.text.split(/\s+/).includes(want);
    return { ok, detail: ok ? "token file verified" : `expected the line ${want} at /.well-known/list402.txt (got HTTP ${r.status})` };
  } catch (e) {
    return { ok: false, detail: "token file unreachable: " + String(e).slice(0, 100) };
  }
}

// Run registry: in-memory first, best-effort JSON mirror on
// disk (/tmp survives a warm serverless instance but is NOT
// durable across instances). The receipt returned by the paid
// call remains the source of truth.
const runs = new Map();
const RUNS_DIR = "/tmp/list402-runs";
function persistRun(run) {
  try {
    const fs = require_node_fs();
    fs.mkdirSync(RUNS_DIR, { recursive: true });
    fs.writeFileSync(`${RUNS_DIR}/${run.run_id}.json`, JSON.stringify(run));
  } catch { /* best effort */ }
}
function readRunFromDisk(id) {
  try { return JSON.parse(require_node_fs().readFileSync(`${RUNS_DIR}/${id}.json`, "utf8")); }
  catch { return null; }
}
function require_node_fs() {
  // eslint-disable-next-line no-undef
  return process.getBuiltinModule ? process.getBuiltinModule("node:fs") : require("node:fs");
}
export function saveRun(run) {
  runs.set(run.run_id, run);
  if (runs.size > 500) runs.delete(runs.keys().next().value);
  persistRun(run);
}
export function getRun(id) {
  id = String(id || "");
  if (runs.has(id)) return runs.get(id);
  const fromDisk = readRunFromDisk(id);
  if (fromDisk) { runs.set(id, fromDisk); return fromDisk; }
  return null;
}
export function newRunId(host) { return "run_" + crypto.createHash("sha256").update(host + ":" + Date.now() + ":" + crypto.randomBytes(8)).digest("hex").slice(0, 16); }
