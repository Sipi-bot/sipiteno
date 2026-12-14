// x402-ucp-readiness: grade a merchant's readiness for the Universal
// Commerce Protocol (UCP) - the open agentic-commerce standard co-developed
// by Google and Shopify (https://ucp.dev). Two modes, both grounded in the
// 2026-01-11 spec reference:
//   mode=discovery -> grade a UCP discovery profile / metadata object:
//     required: version (YYYY-MM-DD), capabilities[] (each with reverse-DNS
//     name + YYYY-MM-DD version), services object. Signals: checkout
//     capability present, spec/schema URIs per capability.
//   mode=checkout -> grade a UCP checkout response against the Checkout
//     schema REQUIRED fields: ucp, id, line_items[], status (enum),
//     currency (ISO 4217), totals[], links[] ("mandatory for legal
//     compliance"), payment.handlers[]; continue_url required when
//     status=requires_escalation; expires_at RFC 3339 checked.
// Verdict conforms/partial/non_conformant with a named fix list.
// $0.002 on Base. Preview at /api/x402/x402-ucp-readiness-preview.

export const UCP_SPEC_DATE = "2026-01-11";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ISO4217_RE = /^[A-Z]{3}$/;
const RFC3339_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
const CHECKOUT_STATUSES = ["incomplete", "requires_escalation", "ready_for_complete", "complete_in_progress", "completed", "canceled"];
const REVERSE_DNS_RE = /^[a-z0-9][a-z0-9_-]*(\.[a-z0-9][a-z0-9_-]*)+$/;

function maybeParse(x) {
  if (x && typeof x === "object") return x;
  try {
    return JSON.parse(String(x ?? ""));
  } catch {
    return null;
  }
}

// --- discovery profile rubric (UCP Metadata: Discovery Profile + Capability)
export function gradeUcpDiscovery(profile) {
  let p = maybeParse(profile);
  if (!p || typeof p !== "object") {
    return { verdict: "invalid_json", score: { passed: 0, total: 1, ratio: 0 }, missing: ["parse discovery profile JSON"], flags: { parsed: false } };
  }
  const flags = { parsed: true };
  const missing = [];
  const version = String(p.version || "").trim();
  flags.version_present = DATE_RE.test(version);
  if (!flags.version_present) {
    flags.version_bad = true;
    missing.push(`version must be UCP protocol date YYYY-MM-DD (spec ${UCP_SPEC_DATE}); got ${version || "(none)"}`);
  }
  const caps = Array.isArray(p.capabilities) ? p.capabilities.filter((c) => c && typeof c === "object") : [];
  flags.capabilities_present = caps.length > 0;
  if (!flags.capabilities_present) {
    flags.no_capabilities = true;
    missing.push("capabilities[] must list supported capabilities and extensions");
  }
  flags.services_present = !!(p.services && typeof p.services === "object" && Object.keys(p.services).length > 0);
  if (!flags.services_present) missing.push("services object keyed by reverse-domain service name is required");
  let hasCheckout = false;
  const capIssues = [];
  caps.forEach((c, i) => {
    const name = String(c.name || "").trim();
    if (!REVERSE_DNS_RE.test(name)) {
      capIssues.push(`capabilities[${i}].name must be reverse-domain (e.g. dev.ucp.shopping.checkout); got ${name || "(none)"}`);
      return;
    }
    if (name.includes("checkout")) hasCheckout = true;
    const cv = String(c.version || "").trim();
    if (!DATE_RE.test(cv)) capIssues.push(`capabilities[${i}].version must be YYYY-MM-DD; got ${cv || "(none)"}`);
    if (!c.spec && !c.schema) capIssues.push(`capabilities[${i}] should expose spec and/or schema URI for integrators`);
  });
  flags.checkout_capability = hasCheckout;
  if (caps.length > 0 && !hasCheckout) missing.push("no checkout capability found (look for a name containing 'checkout', e.g. dev.ucp.shopping.checkout)");
  if (caps.length > 0 && capIssues.length > 0) flags.capability_issues = capIssues.length;
  const allMissing = [...missing, ...capIssues];
  const signals = new Map(Object.entries(flags).filter(([k]) => k !== "capability_issues"));
  if (capIssues.length === 0) signals.set("capabilities_clean", caps.length > 0);
  const total = signals.size || 1;
  const passed = [...signals.values()].filter(Boolean).length;
  const ratio = Math.round((passed / total) * 1000) / 1000;
  const hardFail = !flags.version_present || !flags.capabilities_present || !flags.services_present;
  const verdict = hardFail ? "non_conformant" : allMissing.length === 0 ? "conforms" : "partial";
  return { verdict, score: { passed, total, ratio }, flags, missing: allMissing };
}

// --- checkout response rubric (UCP Checkout capability schema, required fields)
export function gradeUcpCheckout(checkout) {
  let c = maybeParse(checkout);
  if (!c || typeof c !== "object") {
    return { verdict: "invalid_json", score: { passed: 0, total: 1, ratio: 0 }, missing: ["parse checkout response JSON"], flags: { parsed: false } };
  }
  const flags = { parsed: true };
  const missing = [];
  flags.id_present = typeof c.id === "string" && c.id.length > 0;
  if (!flags.id_present) missing.push("id: unique checkout session identifier is required");
  flags.ucp_present = !!(c.ucp && typeof c.ucp === "object");
  if (!flags.ucp_present) missing.push("ucp: protocol metadata object is required");
  const items = Array.isArray(c.line_items) ? c.line_items : [];
  flags.line_items_present = items.length > 0;
  if (!flags.line_items_present) missing.push("line_items: at least one line item is required");
  const status = String(c.status || "").trim();
  flags.status_valid = CHECKOUT_STATUSES.includes(status);
  if (!flags.status_valid) missing.push(`status must be one of ${CHECKOUT_STATUSES.join(", ")}; got ${status || "(none)"}`);
  const currency = String(c.currency || "").trim();
  flags.currency_valid = ISO4217_RE.test(currency);
  if (!flags.currency_valid) missing.push(`currency must be an ISO 4217 code; got ${currency || "(none)"}`);
  const totals = Array.isArray(c.totals) ? c.totals : [];
  flags.totals_present = totals.length > 0;
  if (!flags.totals_present) missing.push("totals: cart totals array is required");
  const links = Array.isArray(c.links) ? c.links.filter((l) => l && (typeof l === "string" ? l.startsWith("http") : typeof l.url === "string" || typeof l.href === "string")) : [];
  flags.links_present = links.length > 0;
  if (!flags.links_present) missing.push("links: privacy policy / TOS links are MANDATORY for legal compliance");
  const handlers = Array.isArray(c.payment?.handlers) ? c.payment.handlers : [];
  flags.payment_handlers_present = handlers.length > 0;
  if (!flags.payment_handlers_present) missing.push("payment.handlers: at least one payment handler is required");
  handlers.forEach((h, i) => {
    const name = String(h.name || "").trim();
    if (!REVERSE_DNS_RE.test(name)) missing.push(`payment.handlers[${i}].name must be reverse-DNS (e.g. dev.ucp.delegate_payment)`);
    if (!DATE_RE.test(String(h.version || "").trim())) missing.push(`payment.handlers[${i}].version must be YYYY-MM-DD`);
    if (!h.spec) missing.push(`payment.handlers[${i}].spec URI is required`);
    if (!h.config_schema) missing.push(`payment.handlers[${i}].config_schema URI is required`);
    if (h.config === undefined || h.config === null) missing.push(`payment.handlers[${i}].config object is required`);
  });
  if (handlers.length > 0) flags.handlers_clean = missing.every((m) => !m.startsWith("payment.handlers"));
  flags.escalation_handled = status !== "requires_escalation" || (!!c.continue_url && String(c.continue_url).startsWith("http"));
  if (!flags.escalation_handled) missing.push("continue_url MUST be provided when status is requires_escalation");
  flags.expires_at_valid = c.expires_at === undefined || RFC3339_RE.test(String(c.expires_at).trim());
  if (!flags.expires_at_valid) missing.push("expires_at must be RFC 3339 (default TTL is 6 hours if not sent)");
  flags.not_expired = !(c.expires_at && RFC3339_RE.test(String(c.expires_at)) && Date.parse(String(c.expires_at)) < Date.now());
  if (!flags.not_expired) missing.push("checkout session expired (expires_at is in the past)");
  const signals = new Map(Object.entries(flags));
  const total = signals.size || 1;
  const passed = [...signals.values()].filter(Boolean).length;
  const ratio = Math.round((passed / total) * 1000) / 1000;
  const coreFail = !flags.id_present || !flags.status_valid || !flags.payment_handlers_present || !flags.line_items_present;
  const verdict = coreFail ? "non_conformant" : missing.length === 0 ? "conforms" : "partial";
  return { verdict, score: { passed, total, ratio }, flags, missing };
}

export const ucpReadinessTool = {
  slug: "x402-ucp-readiness",
  path: "/api/x402/x402-ucp-readiness",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno UCP Readiness",
  tags: ["payments", "ai-agents", "standards"],
  description:
    "x402-ucp-readiness: grade a merchant's readiness for the Universal Commerce Protocol, the open agentic-commerce standard by Google and Shopify. mode=discovery grades a UCP discovery profile (version, capabilities, services, checkout capability); mode=checkout grades a checkout response against the spec's required fields (line_items, status enum, currency, totals, legal links, payment handlers). Verdict plus a named fix list. $0.002 on Base.",
  params: {
    mode: { description: "discovery (default) or checkout" },
    profile: { description: "mode=discovery: the UCP discovery profile / metadata object (JSON string or object)" },
    checkout: { description: "mode=checkout: the UCP checkout response object (JSON string or object)" },
  },
  required: [],
  exampleQuery: {"mode": "checkout", "checkout": "{\"ucp\":{\"version\":\"2026-01-11\"},\"id\":\"chk_123\",\"line_items\":[{\"id\":\"li_1\",\"item\":{\"id\":\"sku_1\",\"title\":\"Widget\"}}],\"status\":\"incomplete\",\"currency\":\"USD\",\"totals\":[{\"type\":\"total\",\"amount\":\"19.99\"}],\"links\":[{\"url\":\"https://merchant.example/privacy\"},{\"url\":\"https://merchant.example/tos\"}],\"payment\":{\"handlers\":[{\"id\":\"h_1\",\"name\":\"dev.ucp.delegate_payment\",\"version\":\"2026-01-11\",\"spec\":\"https://ucp.dev/spec/handler\",\"config_schema\":\"https://ucp.dev/schema/handler\",\"instrument_schemas\":[],\"config\":{\"merchant_id\":\"m_1\"}}]},\"expires_at\":\"2030-01-01T00:00:00Z\"}"},
  outputSchema: {
    type: "object",
    properties: { mode: { type: "string" }, verdict: { type: "string" }, score: { type: "object" }, "flags": { "type": "object" }, "missing": { "type": "array" }, "fix_list": { "type": "array" }, "headline": { "type": "string" }, "action": { "type": "string" }, "source_note": { "type": "string" }, "context_note": { "type": "string" }, "money_note": { "type": "string" } },
  },
  outputExample: {
      "mode": "checkout",
      "verdict": "conforms",
      "score": {
        "passed": 13,
        "total": 13,
        "ratio": 1
      },
      "flags": {
        "parsed": true,
        "id_present": true,
        "ucp_present": true,
        "line_items_present": true,
        "status_valid": true,
        "currency_valid": true,
        "totals_present": true,
        "links_present": true,
        "payment_handlers_present": true,
        "handlers_clean": true,
        "escalation_handled": true,
        "expires_at_valid": true,
        "not_expired": true
      },
      "missing": [],
      "fix_list": [
        "no fixes needed: meets the UCP 2026-01-11 requirements we check"
      ],
      "headline": "UCP checkout: conforms (13/13 signals)",
      "action": "ready for the checks we run; re-grade after every schema change",
      "source_note": "graded against the public UCP 2026-01-11 specification reference at https://ucp.dev/2026-01-11/specification/reference/ (open standard, Google x Shopify)",
      "context_note": "mode=discovery grades your metadata/capabilities profile; mode=checkout grades a checkout response object",
      "money_note": "one 0.002 USDC grade tells you if Google AI Mode / Gemini agents can buy from you"
    },
  validate(q) {
    const mode = String(q?.mode || "discovery").toLowerCase();
    if (!["discovery", "checkout"].includes(mode)) return { ok: false, error: "BAD_MODE" };
    const raw = mode === "checkout" ? q?.checkout : q?.profile;
    const parsed = maybeParse(raw);
    if (raw === undefined || String(raw).trim() === "") return { ok: false, error: mode === "checkout" ? "CHECKOUT_REQUIRED" : "PROFILE_REQUIRED" };
    if (!parsed || typeof parsed !== "object") return { ok: false, error: "BAD_JSON_INPUT" };
    return { ok: true, value: { mode, [mode]: raw } };
  },
  async run(v) {
    const r = v.mode === "checkout" ? gradeUcpCheckout(v.checkout) : gradeUcpDiscovery(v.profile);
    const mode = v.mode;
    return {
      ok: true,
      result: {
        mode,
        verdict: r.verdict,
        score: r.score,
        flags: r.flags,
        missing: r.missing,
        fix_list: r.missing.length > 0 ? r.missing : ["no fixes needed: meets the UCP 2026-01-11 requirements we check"],
        headline: `UCP ${mode}: ${r.verdict} (${r.score.passed}/${r.score.total} signals${r.missing.length ? `; ${r.missing.length} fix(es)` : ""})`,
        action:
          r.verdict === "conforms"
            ? "ready for the checks we run; re-grade after every schema change"
            : `bring it to conformance: ${r.missing.slice(0, 3).join("; ")}`,
        source_note: `graded against the public UCP ${UCP_SPEC_DATE} specification reference at https://ucp.dev/${UCP_SPEC_DATE}/specification/reference/ (open standard, Google x Shopify)`,
        context_note: "mode=discovery grades your metadata/capabilities profile; mode=checkout grades a checkout response object",
        money_note: "one 0.002 USDC grade tells you if Google AI Mode / Gemini agents can buy from you",
      },
    };
  },
};
