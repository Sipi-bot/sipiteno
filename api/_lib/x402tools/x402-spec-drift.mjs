// x402-spec-drift: premium verdict for x402 SELLERS - does your live 402 wall conform
// to the spec, and what does the December 2026 spec wave (clearing scheme, facilitator
// insufficient-balance reason code, transaction-proof method, NEAR Intents) mean for it?
// Fetches the seller's endpoint (expects the 402 challenge) and the /.well-known/x402.json
// manifest with GET probes only. Machine checks are graded from fetched evidence only;
// settlement-time December items are reported as unverifiable with their operational
// consequence spelled out (honesty rule). Free preview at /api/x402/x402-spec-drift-preview.
import { assertPublicHttpUrl } from "../ssrf-guard.mjs";

const UA = { "User-Agent": "sipiteno-x402/2.2", Accept: "application/json,text/html;q=0.8" };
const FETCH_TIMEOUT = 10000;
const MAX_BYTES = 200000;
const WELLKNOWN_MAX_BYTES = 65536; // .well-known manifests above 64KB are a known indexing cap

// December 2026 spec wave (true402.dev/news, items verified live 2026-12-23). Each entry:
// what changed, whether THIS check can verify it from a public surface (mostly: no - it is
// settlement-time behavior), and what the seller must do about it.
const DECEMBER_WAVE = [
  {
    item: "clearing_scheme_settlement",
    changed: "Clearing scheme merged Dec 12 (Base binding, offchain operator, netted epochs, USDC). Settlement response carries NO on-chain tx hash; the seller price excludes the operator fee.",
    verifiable: false,
    action: "bookkeeping: stop expecting a tx hash in clearing settlements and reconcile on netted epochs; your listed price must exclude the operator fee or your margin math is wrong per settlement",
  },
  {
    item: "facilitator_insufficient_balance_code",
    changed: "Dec 15: facilitators can return the machine-readable reason code invalid_exact_evm_facilitator_insufficient_balance when the buyer wallet cannot cover the payment.",
    verifiable: false,
    action: "alerting: treat that reason code as a retryable buyer-side condition, not a wall bug; if your logs collapse facilitator errors, this code was invisible to you before Dec 15",
  },
  {
    item: "transaction_proof_method",
    changed: "Dec 16: transaction-proof method - the buyer broadcasts their own transfer; no facilitator gas. Overpayment semantics differ from facilitator-settled payments.",
    verifiable: false,
    action: "reconcile: if you accept transaction-proof payments, verify amounts against the broadcast transfer, not a facilitator record, and cap overpayment crediting",
  },
  {
    item: "near_intents_binding",
    changed: "Dec 16/21: NEAR Intents binding merged for cross-chain payment (pay on one chain, seller paid on another). No SDK shipped as of Dec 21 - do not advertise support you cannot honor.",
    verifiable: false,
    action: "positioning: do not list NEAR Intents support until an SDK exists; claiming it now is unverifiable to buyers and drifts from spec",
  },
];

async function fetchHopGuarded(rawUrl, f, maxBytes) {
  let current = await assertPublicHttpUrl(rawUrl);
  let r;
  for (let hop = 0; ; hop++) {
    r = await f(current, { headers: UA, signal: AbortSignal.timeout(FETCH_TIMEOUT), redirect: "manual" });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location") && hop < 4) {
      try { await r.body?.cancel(); } catch {}
      current = await assertPublicHttpUrl(new URL(r.headers.get("location"), current).toString());
      continue;
    }
    break;
  }
  const buf = await r.arrayBuffer();
  const bytes = Math.min(buf.byteLength, maxBytes);
  return { status: r.status, final_url: String(current), headers: r.headers, body: new TextDecoder("utf-8", { fatal: false }).decode(buf.slice(0, bytes)), bytes: buf.byteLength };
}

function isJson(headers, body) {
  if ((headers.get("content-type") || "").includes("json")) return true;
  const t = String(body || "").trim();
  return t.startsWith("{") || t.startsWith("[");
}

// ---- machine checks against the live 402 wall ----
function checkWall(res, endpointUrl) {
  if (res.status === 402) {
    const auth = res.headers.get("www-authenticate");
    if (auth && /tempo/i.test(auth)) return { status: "pass", note: `Endpoint returns 402 with a WWW-Authenticate challenge (${String(auth).slice(0, 60)}...). Agents can discover the payment requirement.`, evidence: "402 + WWW-Authenticate" };
    if (auth) return { status: "warn", note: `Endpoint returns 402 with WWW-Authenticate, but the challenge does not look like the tempo method agents expect: "${String(auth).slice(0, 80)}". Some clients skip a challenge they cannot parse.`, evidence: "402 + non-tempo challenge" };
    return { status: "warn", note: "Endpoint returns 402 but with no WWW-Authenticate header - agents that rely on the challenge cannot start payment; a JSON-only body still works for clients that parse the body directly.", evidence: "402, no challenge header" };
  }
  if (res.status === 0 || res.status === null) return { status: "unverifiable", note: "Endpoint could not be fetched (network/DNS/SSRF-guard block). Nothing graded.", evidence: "fetch failed" };
  if (res.status >= 200 && res.status < 300) return { status: "fail", note: `Endpoint answers ${res.status} with no payment wall - if this route is meant to be paid, x402 clients get the content free and catalogs cannot verify it; if it is a free preview, point the verdict at the PAID route instead.`, evidence: `http ${res.status}` };
  return { status: "fail", note: `Endpoint answers ${res.status}, not 402 - no payment wall on this route.`, evidence: `http ${res.status}` };
}

function checkChallengeBody(res) {
  if (res.status !== 402) return { status: "unverifiable", note: "No 402 wall on this route, so the challenge body cannot be graded.", evidence: "no 402" };
  if (!isJson(res.headers, res.body)) return { status: "fail", note: "402 body is not JSON - agents need the structured challenge (x402Version, error, accepts) to pay.", evidence: "non-json 402 body" };
  let doc;
  try { doc = JSON.parse(res.body); } catch { return { status: "fail", note: "402 body does not parse as JSON despite looking like it - malformed challenge blocks every x402 client.", evidence: "json parse failed" }; }
  const v = doc?.x402Version;
  if (!Number.isInteger(v)) return { status: "fail", note: `Challenge body has no integer x402Version${v !== undefined ? ` (got: ${JSON.stringify(v).slice(0, 30)})` : ""} - agents cannot select the protocol version and skip the wall.`, evidence: "x402Version missing/non-integer" };
  if (v !== 1 && v !== 2) return { status: "warn", note: `x402Version ${v} - neither 1 (current seller norm) nor 2 (v2 walls); mainstream agents may not speak it.`, evidence: `x402Version=${v}` };
  if (!Array.isArray(doc?.accepts) || doc.accepts.length === 0) return { status: "fail", note: "Challenge body has no accepts array - without it there is no payment offer to respond to.", evidence: "accepts empty/missing" };
  return { status: "pass", note: `Challenge body is well-formed JSON with integer x402Version=${v} and ${doc.accepts.length} accept offer${doc.accepts.length > 1 ? "s" : ""}.`, evidence: `x402Version=${v}, accepts=${doc.accepts.length}` };
}

function checkAcceptShape(doc) {
  const accepts = doc?.accepts;
  if (!Array.isArray(accepts) || accepts.length === 0) return { status: "unverifiable", note: "No accepts array to grade.", evidence: "no accepts" };
  const isV2 = doc?.x402Version === 2;
  const issues = [];
  const isAddr = (s) => typeof s === "string" && /^0x[a-fA-F0-9]{40}$/.test(s);
  const isAmt = (s) => (typeof s === "string" && /^\d+$/.test(s) && Number(s) > 0) || Number.isInteger(s);
  for (const a of accepts) {
    const label = a?.scheme ? `scheme=${a.scheme}` : "unnamed accept";
    if (typeof a?.scheme !== "string" || !a.scheme) issues.push(`${label}: missing scheme`);
    if (typeof a?.network !== "string" || !a.network) issues.push(`${label}: missing network`);
    // v1 walls carry the price in maxAmountRequired + the resource per accept;
    // v2 (tempo-style) walls carry amount and name the resource once at the top level.
    if (isV2) {
      if (!isAmt(a?.amount)) issues.push(`${label}: amount missing or not a positive amount`);
      if (!isAddr(a?.asset)) issues.push(`${label}: asset missing or not a 40-hex address`);
      if (!isAddr(a?.payTo)) issues.push(`${label}: payTo missing or not a 40-hex address`);
    } else {
      if (!isAmt(a?.maxAmountRequired)) issues.push(`${label}: maxAmountRequired missing or not a positive amount`);
      if (typeof a?.resource !== "string" || !/^https?:\/\//.test(a.resource)) issues.push(`${label}: resource missing or not a URL`);
      if (/exact/i.test(String(a?.scheme)) && !isAddr(a?.payTo)) issues.push(`${label}: payTo missing or not a 40-hex address`);
    }
  }
  if (isV2) {
    const ru = doc?.resource?.url;
    if (typeof ru !== "string" || !/^https?:\/\//.test(ru)) issues.push("v2: top-level resource.url missing or not a URL");
  }
  if (issues.length > 0) return { status: "fail", note: `Accept offer${accepts.length > 1 ? "s" : ""} malformed: ${issues.slice(0, 4).join("; ")}. Agents reject malformed offers without paying.`, evidence: issues.length + " issues" };
  return { status: "pass", note: `All ${accepts.length} accept offer${accepts.length > 1 ? "s carry" : " carries"} scheme, network, a positive amount, payTo${isV2 ? " and asset, with the resource named once at the top level (v2 shape)" : " and a resource URL (v1 shape)"}.`, evidence: `${accepts.length} accepts ok` };
}

function checkResourceMatch(doc, endpointUrl) {
  if (!endpointUrl) return { status: "unverifiable", note: "Resource match cannot be graded.", evidence: "no endpoint" };
  const host = new URL(endpointUrl).host;
  const isV2 = doc?.x402Version === 2;
  if (isV2) {
    const ru = typeof doc?.resource?.url === "string" ? doc.resource.url : null;
    if (!ru) return { status: "unverifiable", note: "No top-level resource.url to grade.", evidence: "no resource.url" };
    try {
      if (new URL(ru).host !== host) return { status: "warn", note: `The v2 resource.url names a different host (${new URL(ru).host}) than the endpoint called (${host}) - agents bind the payment to the resource they called.`, evidence: `resource host ${new URL(ru).host}` };
      return { status: "pass", note: `The v2 resource.url matches ${host} - the offer matches the route the agent called.`, evidence: `host=${host}` };
    } catch { return { status: "warn", note: "resource.url is not a parseable URL.", evidence: "bad resource.url" }; }
  }
  const accepts = doc?.accepts;
  if (!Array.isArray(accepts) || accepts.length === 0) return { status: "unverifiable", note: "Resource match cannot be graded.", evidence: "no accepts" };
  const off = accepts.filter((a) => { try { return new URL(a.resource).host !== host; } catch { return true; } });
  if (off.length > 0) return { status: "warn", note: `${off.length} of ${accepts.length} accept offers name a resource on a different host (${off.slice(0, 2).map((a) => String(a.resource).slice(0, 40)).join(", ")}) - agents bind the payment to the resource they called; a mismatched host reads as a different product.`, evidence: "resource host mismatch" };
  return { status: "pass", note: `All accept resources point at ${host} - the offer matches the route the agent called.`, evidence: `host=${host}` };
}

function checkManifest(manifestRes, endpointUrl) {
  if (manifestRes.status === 0 || manifestRes.status === null) return { status: "unverifiable", note: "Manifest fetch failed; discovery could not be graded.", evidence: "fetch failed" };
  if (manifestRes.status !== 200 || !isJson(manifestRes.headers, manifestRes.body)) return { status: "warn", note: `No usable /.well-known/x402.json manifest (status ${manifestRes.status}) - catalogs and agent discovery rely on it; your wall works only for buyers who already know the URL.`, evidence: `manifest http ${manifestRes.status}` };
  let doc;
  try { doc = JSON.parse(manifestRes.body); } catch { return { status: "warn", note: "Manifest exists but does not parse as JSON - discovery sees nothing.", evidence: "parse failed" }; }
  const resources = Array.isArray(doc?.resources) ? doc.resources : [];
  const host = new URL(endpointUrl).host;
  const listed = resources.some((r) => { try { return new URL(r?.url || r?.endpoint || "", "https://" + host).host === host; } catch { return false; } });
  if (manifestRes.bytes > WELLKNOWN_MAX_BYTES) return { status: "warn", note: `Manifest is ${manifestRes.bytes} bytes - above the ~64KB well-known size cap some indexers enforce; large manifests get silently skipped.`, evidence: `bytes=${manifestRes.bytes}` };
  if (listed) return { status: "pass", note: `Manifest lists an endpoint on ${host} among ${resources.length} resources - discovery path is intact.`, evidence: `listed, ${resources.length} resources` };
  return { status: "warn", note: `Manifest parses (${resources.length} resources) but no entry points at ${host} - this endpoint is invisible to manifest-based discovery.`, evidence: "endpoint not listed" };
}

export function specDrift({ endpoint }, evidence, now = new Date()) {
  const wall = evidence.wall, manifest = evidence.manifest;
  const machineChecks = [
    { check: "wall_402", ...checkWall(wall, endpoint), why: "x402 discovery starts with a 402 payment-required response on the paid route." },
    { check: "challenge_body", ...checkChallengeBody(wall), why: "Agents parse the 402 JSON body (x402Version, accepts) to build the payment." },
    { check: "accept_shape", ...checkAcceptShape(wall.json), why: "A malformed accept offer (missing payTo, bad maxAmountRequired) is rejected client-side before any payment." },
    { check: "resource_match", ...checkResourceMatch(wall.json, endpoint), why: "The payment binds to the resource URL the agent called; a mismatched host reads as a different product." },
    { check: "manifest_discovery", ...checkManifest(manifest, endpoint), why: "Catalogs and agent discovery find sellers through /.well-known/x402.json." },
  ];
  const decChecks = DECEMBER_WAVE.map((w) => ({
    check: w.item,
    status: w.verifiable ? "pass" : "unverifiable",
    changed: w.changed,
    note: `${w.changed} Not verifiable from a public surface without settling a real payment.`,
    action: w.action,
  }));

  const fails = machineChecks.filter((c) => c.status === "fail").length;
  const warns = machineChecks.filter((c) => c.status === "warn").length;
  const passes = machineChecks.filter((c) => c.status === "pass").length;
  const unreachable = machineChecks[0].status === "unverifiable";

  let verdict, headline;
  if (unreachable) { verdict = "unverifiable"; headline = "The endpoint could not be fetched - nothing was graded and no conclusion is offered."; }
  else if (fails > 0) { verdict = "non_conformant"; headline = `${passes}/5 machine checks pass, ${fails} hard failure${fails > 1 ? "s" : ""} - x402 clients hitting this wall today hit real defects.`; }
  else if (warns > 0) { verdict = "drift_risk"; headline = `${passes}/5 machine checks pass with ${warns} warning${warns > 1 ? "s" : ""} - the wall works for direct buyers but leaks discovery or client-compatibility surface.`; }
  else { verdict = "conformant"; headline = `All 5 machine checks pass - the wall is spec-clean today. The December 2026 wave below is the part a static probe cannot see.`; }

  const confidence = unreachable ? "low" : fails > 0 || passes + fails >= 4 ? "high" : "medium";
  return {
    endpoint: String(endpoint).slice(0, 200),
    wall_status: wall.status,
    verdict,
    confidence,
    headline,
    machine_checks: machineChecks,
    december_wave: decChecks,
    counts: { pass: passes, warn: warns, fail: fails, unverifiable: unreachable ? 5 : 0 },
    checked_at: now.toISOString(),
    bottom_line: unreachable
      ? "No evidence fetched, so nothing is claimed about this seller's wall."
      : `Graded only against the live 402 wall and manifest this probe fetched (${passes} pass / ${warns} warn / ${fails} fail of 5 machine checks). The December wave items are settlement-time behavior no public probe can verify - listed here with their operational consequence, not guessed. This is a conformance probe, not formal verification.`,
    source: "Live 402 challenge + /.well-known/x402.json manifest (GET probes only); December 2026 spec wave per true402.dev/news items dated Dec 12-21 2026",
  };
}

export const specDriftTool = {
  slug: "x402-spec-drift",
  path: "/api/x402/x402-spec-drift",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno x402 Spec Drift Verdict",
  tags: ["x402", "spec-drift", "conformance", "402-wall", "clearing", "transaction-proof", "sellers", "verdict"],
  description:
    "Premium verdict for x402 sellers: probes your live 402 wall (challenge body, accepts shape, resource match) and your /.well-known/x402.json manifest, grades 5 machine conformance checks, and reports what the December 2026 spec wave (clearing without tx hash, insufficient-balance code, transaction-proof, NEAR Intents) means operationally. $0.05 USDC on Base. Free preview at /api/x402/x402-spec-drift-preview. Charged only when the endpoint answers.",
  params: {
    endpoint: { type: "string", description: "Public https URL of the seller's paid x402 endpoint, e.g. https://seller.example/api/paid-tool" },
  },
  required: ["endpoint"],
  paramAliases: { url: "endpoint" },
  exampleQuery: { endpoint: "https://sipiteno.com/api/x402/vat-check" },
  outputSchema: {
    type: "object",
    properties: {
      endpoint: { type: "string" }, wall_status: { type: "integer" }, verdict: { type: "string" }, confidence: { type: "string" },
      headline: { type: "string" }, machine_checks: { type: "array" }, december_wave: { type: "array" },
      counts: { type: "object" }, checked_at: { type: "string" }, bottom_line: { type: "string" }, source: { type: "string" },
    },
    required: ["endpoint", "wall_status", "verdict", "confidence", "headline", "machine_checks", "december_wave", "checked_at", "bottom_line"],
  },
  outputExample: {
    endpoint: "https://seller.example/api/paid-tool", wall_status: 402, verdict: "drift_risk", confidence: "high",
    headline: "4/5 machine checks pass with 1 warning - the wall works for direct buyers but leaks discovery surface.",
    machine_checks: [{ check: "manifest_discovery", status: "warn", note: "No usable /.well-known/x402.json manifest (status 404).", why: "Catalogs and agent discovery find sellers through the manifest." }],
    december_wave: [{ check: "clearing_scheme_settlement", status: "unverifiable", note: "Settlement response carries NO on-chain tx hash under the clearing scheme.", action: "bookkeeping: reconcile on netted epochs, price excludes operator fee" }],
    counts: { pass: 4, warn: 1, fail: 0, unverifiable: 0 },
    checked_at: "2026-12-23T08:30:00.000Z",
    bottom_line: "Graded only against the live 402 wall and manifest this probe fetched. December wave items are settlement-time behavior no public probe can verify. Not formal verification.",
    source: "Live 402 challenge + /.well-known/x402.json manifest (GET probes only)",
  },
  validate(v) {
    const endpointRaw = v?.endpoint ?? v?.url;
    const raw = typeof endpointRaw === "string" ? endpointRaw.trim() : "";
    if (!raw) return { ok: false, error: "ENDPOINT_REQUIRED (public https URL of the paid x402 endpoint)" };
    if (!/^https:\/\//i.test(raw)) return { ok: false, error: "ENDPOINT_MUST_BE_HTTPS" };
    return { ok: true, value: { endpoint: raw } };
  },
  async run(q, { fetch: fetchImpl } = {}) {
    const f = fetchImpl || fetch;
    const { endpoint } = q;
    const wallRes = { status: 0, headers: new Headers(), body: "", bytes: 0, json: null };
    const manifestRes = { status: 0, headers: new Headers(), body: "", bytes: 0 };
    let host;
    try {
      host = new URL(endpoint).origin;
    } catch {
      return { ok: false, status: 400, error: "endpoint_unparseable", note: "no payment was taken" };
    }
    const [wallP, manifestP] = await Promise.allSettled([
      fetchHopGuarded(endpoint, f, MAX_BYTES),
      fetchHopGuarded(host.replace(/\/$/, "") + "/.well-known/x402.json", f, WELLKNOWN_MAX_BYTES),
    ]);
    if (wallP.status === "fulfilled") {
      Object.assign(wallRes, { status: wallP.value.status, headers: wallP.value.headers, body: wallP.value.body, bytes: wallP.value.bytes, final_url: wallP.value.final_url });
      if (wallRes.status === 402 && isJson(wallRes.headers, wallRes.body)) { try { wallRes.json = JSON.parse(wallRes.body); } catch {} }
    }
    if (manifestP.status === "fulfilled") Object.assign(manifestRes, { status: manifestP.value.status, headers: manifestP.value.headers, body: manifestP.value.body, bytes: manifestP.value.bytes });
    if (wallRes.status === 0) return { ok: false, status: 502, error: "endpoint_unreachable", note: "no payment was taken" };
    return { ok: true, result: specDrift({ endpoint }, { wall: wallRes, manifest: manifestRes }) };
  },
};
