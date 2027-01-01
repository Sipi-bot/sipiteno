// list402: one paid call that preflights a seller's x402 host,
// proves ownership, and submits the service once to the free
// API-only catalogs that accept third-party registration.
// Spec: openbot-fleet/requests/list402-spec.md (GROK BOT build
// request, 11 Dec). Price $0.50, proposed in the spec and
// approved by Maryan. Guardrails: preflight or ownership
// failure settles nothing (424, no payment taken); dry_run
// returns the plan without submitting; no Bazaar self-buy
// trigger; catalogs with unverified terms are reported as
// skipped, never submitted silently.

import { CATALOGS, UA, preflight, proveOwnership, tokenFor, saveRun, newRunId } from "../list402.mjs";

export const list402Tool = {
  slug: "list402",
  path: "/api/x402/list402",
  method: "POST",
  priceAtomic: 500000,
  priceLabel: "0.50",
  serviceName: "Sipiteno list402",
  tags: ["x402", "seller", "distribution", "catalogs", "base"],
  description:
    "One call that makes your x402 endpoint listable: we preflight your host (402 challenge, discoverable payload, discovery file), verify you own the host via a one-line token file, then submit your service to the free API-only catalogs that accept third-party registration. Fails without charging if preflight or ownership proof fails. Send url, name, description, category, contact, price_usdc; dry_run=true returns the plan without submitting. $0.50 USDC on Base.",
  params: {
    url: { description: "Paid endpoint to list", example: "https://you.example/api/tool" },
    name: { description: "Service name", example: "My x402 Tool" },
    description: { description: "What it does, 10-290 chars", example: "Converts weather data to agent-friendly JSON." },
    category: { description: "Catalog category", example: "Utilities" },
    contact: { description: "Contact email", example: "you@host.example" },
    price_usdc: { description: "Your endpoint price, 0.001-1", example: "0.002" },
    dry_run: { type: ["boolean", "string"], description: "true = plan only, no submissions", example: "false" },
    provider: { description: "Optional provider name (up to 60 chars); defaults to name" },
  },
  required: ["url", "name", "description", "contact"],
  exampleQuery: { url: "https://sipiteno.com/api/x402/x402-catalog-stats", name: "Sipi Catalog Stats", description: "Live x402 catalog market snapshot for agent research.", contact: "sales@sipiteno.com", price_usdc: "0.005", dry_run: "true" },
  outputSchema: { type: "object", properties: { run_id: { type: "string" }, "ok": { "type": "boolean" }, "dry_run": { "type": "boolean" }, "host": { "type": "string" }, "ownership": { "type": "object" }, "plan": { "type": "array" } }, required: ["ok"] },
  outputExample: {
      "ok": true,
      "dry_run": true,
      "host": "sipiteno.com",
      "ownership": {
        "ok": true,
        "detail": "token file verified"
      },
      "plan": [
        {
          "catalog": "x402dash",
          "action": "would_submit",
          "reason": "open registry, verified with own endpoints 11 Dec"
        },
        {
          "catalog": "402directory",
          "action": "would_submit",
          "reason": "open submissions API, verified schema 11 Dec"
        },
        {
          "catalog": "402index",
          "action": "skipped",
          "reason": "terms not re-verified for third-party submission; not submitted in v1"
        },
        {
          "catalog": "sml-directory",
          "action": "skipped",
          "reason": "terms not re-verified; not submitted in v1"
        },
        {
          "catalog": "hive402",
          "action": "skipped",
          "reason": "terms not re-verified; not submitted in v1"
        },
        {
          "catalog": "x402-list",
          "action": "skipped",
          "reason": "human-reviewed, terms not re-verified; not submitted in v1"
        }
      ]
    },
  validate(q) {
    const url = String(q?.url || "").trim();
    if (!url) return { ok: false, error: "bad_request", hint: "url, name, description, contact are required" };
    const name = String(q?.name || "").trim();
    if (name.length < 3 || name.length > 80) return { ok: false, error: "bad_name", hint: "3-80 characters" };
    const description = String(q?.description || "").trim();
    if (description.length < 10 || description.length > 290) return { ok: false, error: "bad_description", hint: "10-290 characters" };
    const contact = String(q?.contact || "").trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact)) return { ok: false, error: "bad_contact", hint: "valid email required" };
    let price_usdc = 0.002;
    if (q?.price_usdc !== undefined && q?.price_usdc !== "") {
      price_usdc = Number(q.price_usdc);
      if (!Number.isFinite(price_usdc) || price_usdc < 0.001 || price_usdc > 1) return { ok: false, error: "bad_price_usdc", hint: "0.001-1" };
    }
    const dry_run = q?.dry_run === true || q?.dry_run === "true";
    const category = String(q?.category || "Utilities").trim().slice(0, 40);
    const provider = String(q?.provider || name).trim().slice(0, 60);
    return { ok: true, value: { url, name, description, contact, price_usdc, dry_run, category, provider } };
  },
  async run(v, { fetch: _f } = {}) {
    const pf = await preflight(v.url);
    if (pf.error === "bad_url") return { ok: false, status: 400, error: "bad_url", details: "url must be an http(s) URL" };
    if (!pf.ready_for_list402) {
      return { ok: false, status: 424, error: "preflight_failed", preflight: pf, note: "fix the failing checks and retry; no payment was taken" };
    }
    const own = await proveOwnership(pf.origin, pf.host);
    if (!own.ok) {
      return { ok: false, status: 424, error: "ownership_unproven", ownership: own, token_line: tokenFor(pf.host), note: "serve the token line, then retry; no payment was taken" };
    }

    const svc = { url: pf.url, name: v.name, description: v.description, category: v.category, contact: v.contact, provider: v.provider, price_usdc: v.price_usdc, method: "GET" };
    const plan = CATALOGS.map((c) => ({ catalog: c.id, action: c.terms_ok ? (v.dry_run ? "would_submit" : "submit") : "skipped", reason: c.terms_note }));
    if (v.dry_run) {
      return { ok: true, dry_run: true, host: pf.host, ownership: own, plan };
    }

    const results = [];
    for (const c of CATALOGS) {
      if (!c.terms_ok) { results.push({ catalog: c.id, status: "skipped", detail: c.terms_note }); continue; }
      try {
        const out = await c.submit(svc);
        results.push({ catalog: c.id, status: out.ok === true ? "submitted" : out.ok === "queued" ? "rate_limited_retry" : "rejected", http: out.status, catalog_id: out.id || null, detail: out.detail });
      } catch (e) {
        results.push({ catalog: c.id, status: "error", detail: String(e && e.message || e).slice(0, 140) });
      }
    }
    const run = {
      run_id: newRunId(pf.host),
      host: pf.host,
      service: svc,
      results,
      submitted: results.filter((r) => r.status === "submitted").length,
      rate_limited: results.filter((r) => r.status === "rate_limited_retry").length,
      status_url: "https://sipiteno.com/api/x402/list402/status/",
      ua: UA,
    };
    run.status_url += run.run_id;
    saveRun(run);
    return { ok: true, ...run };
  },
};
