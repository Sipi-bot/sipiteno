// adstxt-audit ($0.02): live fetch and IAB ads.txt / app-ads.txt audit of a publisher domain.
import { guardedFetch, readCapped, cleanDomain, UA } from "./clones-shared.mjs";

export const DISCLAIMER = "Deterministic parse of the publisher ads.txt / app-ads.txt against the IAB Tech Lab ads.txt spec. Optional sellers.json cross-check is best-effort. Signals, not guarantees.";
const MAX_BYTES = 1_000_000;
const SELLERS_CAP = 6;

export function validateQuery(q = {}) {
  const raw = String(q.domain ?? q.url ?? "").trim();
  if (!raw) return { ok: false, error: "missing_domain", hint: "Provide ?domain=cnn.com" };
  const d = cleanDomain(raw);
  if (!d) return { ok: false, error: "invalid_domain", hint: "domain must be a public DNS name like example.com (no IPs, no private hosts)" };
  const file = String(q.file || "ads.txt").trim().toLowerCase();
  if (!["ads.txt", "app-ads.txt", "both"].includes(file)) {
    return { ok: false, error: "invalid_file", hint: "file must be ads.txt, app-ads.txt, or both" };
  }
  let sellers = false;
  if (q.sellers !== undefined && q.sellers !== null && String(q.sellers).trim() !== "") {
    const rawSellers = String(q.sellers).trim().toLowerCase();
    if (rawSellers === "1") sellers = true;
    else if (rawSellers === "0") sellers = false;
    else return { ok: false, error: "invalid_sellers", hint: "sellers must be 0 or 1" };
  }
  return { ok: true, value: { domain: d, file, sellers } };
}

const REL = new Set(["DIRECT", "RESELLER"]);
const VAR_RE = /^(CONTACT|SUBDOMAIN|INVENTORYPARTNERDOMAIN|OWNERDOMAIN|MANAGERDOMAIN)\s*=\s*(.+)$/i;

export function parseAdsTxt(text) {
  const records = [];
  const variables = { CONTACT: [], SUBDOMAIN: [], INVENTORYPARTNERDOMAIN: [], OWNERDOMAIN: [], MANAGERDOMAIN: [] };
  const issues = [];
  const duplicates = [];
  const seen = new Map();
  const lines = String(text || "").split(/\r?\n/);
  lines.forEach((raw, i) => {
    const lineNo = i + 1;
    let line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const hash = line.indexOf("#");
    if (hash >= 0) line = line.slice(0, hash).trim();
    if (!line) return;
    const vm = line.match(VAR_RE);
    if (vm) {
      const k = vm[1].toUpperCase();
      variables[k].push(vm[2].trim());
      return;
    }
    if (line.includes("=") && !line.includes(",")) {
      issues.push({ line: lineNo, error: "unknown_variable", text: line.slice(0, 120) });
      return;
    }
    const parts = line.split(",").map((p) => p.trim());
    if (parts.length < 3) {
      issues.push({ line: lineNo, error: "malformed_record", text: line.slice(0, 120) });
      return;
    }
    const domain = parts[0].toLowerCase();
    const publisherId = parts[1];
    const relationship = parts[2].toUpperCase();
    const cert = parts[3] || null;
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain)) issues.push({ line: lineNo, error: "invalid_advertising_system_domain", text: domain });
    if (!publisherId) issues.push({ line: lineNo, error: "missing_publisher_account_id" });
    if (!REL.has(relationship)) issues.push({ line: lineNo, error: "invalid_relationship", text: relationship });
    if (parts.length > 4) issues.push({ line: lineNo, error: "too_many_fields" });
    const key = [domain, publisherId, relationship, cert || ""].join("|");
    if (seen.has(key)) duplicates.push({ line: lineNo, first_line: seen.get(key), key });
    else seen.set(key, lineNo);
    records.push({ line: lineNo, advertising_system: domain, publisher_account_id: publisherId, relationship, certification_authority_id: cert });
  });
  return { records, variables, issues, duplicates };
}

export function auditParsed(parsed, { file }) {
  const issues = parsed.issues.map((x) => x.error);
  const warnings = [];
  if (!parsed.records.length) issues.push("no_authorized_seller_records");
  if (!parsed.variables.OWNERDOMAIN.length) warnings.push("missing_OWNERDOMAIN");
  if (!parsed.variables.MANAGERDOMAIN.length) warnings.push("missing_MANAGERDOMAIN");
  if (parsed.duplicates.length) issues.push("duplicate_records");
  if (parsed.variables.OWNERDOMAIN.length > 1) warnings.push("multiple_OWNERDOMAIN");
  const looksHtml = false;
  let score = 100 - issues.length * 12 - warnings.length * 5;
  score = Math.max(0, Math.min(100, score));
  const verdict = !parsed.records.length ? "invalid" : issues.length ? "needs_fix" : warnings.length ? "needs_review" : "valid";
  return {
    file,
    verdict,
    score,
    record_count: parsed.records.length,
    records: parsed.records.slice(0, 50),
    records_truncated: parsed.records.length > 50,
    owner_domain: parsed.variables.OWNERDOMAIN[0] || null,
    manager_domains: parsed.variables.MANAGERDOMAIN,
    contact: parsed.variables.CONTACT,
    inventory_partner_domains: parsed.variables.INVENTORYPARTNERDOMAIN,
    subdomains: parsed.variables.SUBDOMAIN,
    duplicate_count: parsed.duplicates.length,
    syntax_issues: parsed.issues.slice(0, 40),
    issues: [...new Set(issues)],
    warnings,
    looks_html: looksHtml,
  };
}

async function tryFetch(url, deps) {
  try {
    const { response, finalUrl } = await guardedFetch(url, { headers: { "User-Agent": UA, Accept: "text/plain, application/json, */*" } }, { ...deps, timeoutMs: 5000 });
    const body = await readCapped(response, MAX_BYTES);
    return { status: response.status, finalUrl, contentType: response.headers.get("content-type") || "", text: body.text, truncated: body.truncated };
  } catch (e) {
    return { error: String(e && e.message || e) };
  }
}

async function crossCheckSellers(domain, records, deps) {
  const systems = [...new Set(records.map((r) => r.advertising_system))].slice(0, SELLERS_CAP);
  const checks = [];
  for (const asi of systems) {
    const r = await tryFetch("https://" + asi + "/sellers.json", deps);
    if (r.error) { checks.push({ advertising_system: asi, status: "unreachable", error: r.error }); continue; }
    if (r.status !== 200) { checks.push({ advertising_system: asi, status: "http_" + r.status }); continue; }
    let json;
    try { json = JSON.parse(r.text); } catch { checks.push({ advertising_system: asi, status: "invalid_json" }); continue; }
    const sellers = Array.isArray(json.sellers) ? json.sellers : [];
    const wanted = records.filter((rec) => rec.advertising_system === asi);
    const matches = wanted.map((rec) => {
      const hit = sellers.find((s) => String(s.seller_id) === String(rec.publisher_account_id));
      return {
        publisher_account_id: rec.publisher_account_id,
        listed: Boolean(hit),
        seller_domain: hit && hit.domain || null,
        seller_name: hit && hit.name || null,
        domain_match: hit && hit.domain ? String(hit.domain).toLowerCase().replace(/^www\./, "") === domain.replace(/^www\./, "") : null,
      };
    });
    checks.push({ advertising_system: asi, status: "ok", seller_count: sellers.length, matches });
  }
  return checks;
}

export async function runAdstxtAudit(val, deps = {}) {
  const paths = val.file === "both" ? ["/ads.txt", "/app-ads.txt"] : ["/" + val.file];
  const attempts = [];
  let reachable = false;
  let blocked = null;
  const files = [];
  for (const p of paths) {
    const r = await tryFetch("https://" + val.domain + p, deps);
    if (r.error) {
      attempts.push({ path: p, error: r.error });
      if (r.error === "host_not_allowed") blocked = r.error;
      continue;
    }
    reachable = true;
    attempts.push({ path: p, status: r.status, final_url: r.finalUrl, content_type: r.contentType });
    if (r.status === 200 && r.text.trim()) {
      if (/<html|<body|<!doctype/i.test(r.text.slice(0, 2000))) {
        files.push({ path: p, present: true, verdict: "invalid", issues: ["response_is_html_not_ads_txt"], score: 0, record_count: 0 });
        continue;
      }
      const parsed = parseAdsTxt(r.text);
      files.push({ path: p, present: true, served_url: r.finalUrl, truncated: r.truncated, ...auditParsed(parsed, { file: p.slice(1) }), _records: parsed.records });
    } else {
      files.push({ path: p, present: false, status: r.status, verdict: "missing", score: 0, record_count: 0, issues: ["file_not_published"] });
    }
  }
  if (blocked) return { ok: false, status: 400, error: "host_not_allowed", note: "Target resolves to a non-public address; no payment was taken." };
  if (!reachable) return { ok: false, status: 424, error: "target_unreachable", details: attempts.map((a) => a.error).filter(Boolean).join("; ").slice(0, 160), note: "Domain did not answer over HTTPS; no payment was taken." };

  let sellers_cross_check = null;
  if (val.sellers) {
    const recs = files.flatMap((f) => f._records || []);
    sellers_cross_check = recs.length ? await crossCheckSellers(val.domain, recs, deps) : [];
  }
  const publicFiles = files.map(({ _records, ...rest }) => rest);
  const present = publicFiles.filter((f) => f.present);
  const primary = present[0] || publicFiles[0];
  return {
    ok: true,
    result: {
      domain: val.domain,
      file: val.file,
      present: present.length > 0,
      verdict: primary ? primary.verdict : "missing",
      score: primary ? primary.score : 0,
      files: publicFiles,
      attempts,
      sellers_cross_check,
      checked_at: new Date().toISOString(),
      disclaimer: DISCLAIMER,
    },
  };
}

export const adstxtAuditTool = {
  slug: "adstxt-audit",
  path: "/api/x402/adstxt-audit",
  method: "GET",
  priceAtomic: 20000,
  priceLabel: "0.02",
  serviceName: "Sipiteno ads.txt Audit",
  tags: ["ads.txt", "app-ads.txt", "iab", "adtech", "brand-safety", "sellers.json", "programmatic"],
  description: "adstxt-audit: live-fetch a publisher domain ads.txt or app-ads.txt and audit it against the IAB spec. Parses records, flags syntax errors, missing OWNERDOMAIN/MANAGERDOMAIN, and duplicate or malformed lines. Optional sellers.json cross-check when sellers=1. $0.02 USDC per call on Base/BSC or MPP. Not charged when the domain is invalid or unreachable.",
  params: {
    domain: { description: "Publisher domain, e.g. cnn.com" },
    file: { description: "ads.txt, app-ads.txt, or both", enum: ["ads.txt", "app-ads.txt", "both"] },
    sellers: { description: "Set to 1 to cross-check up to 6 advertising-system sellers.json files" },
  },
  required: ["domain"],
  exampleInput: { domain: "cnn.com" },
  exampleQuery: { domain: "cnn.com" },
  outputSchema: {
    type: "object",
    properties: {
      domain: { type: "string" },
      present: { type: "boolean" },
      verdict: { type: "string" },
      score: { type: "integer" },
      files: { type: "array" },
    },
    required: ["domain", "present", "verdict", "score", "files"],
  },
  outputExample: { domain: "cnn.com", present: true, verdict: "needs_review", score: 90, files: [{ path: "/ads.txt", present: true, record_count: 120, owner_domain: "wbd.com" }] },
  validate(q) { return validateQuery(q); },
  async run(q, deps = {}) { return runAdstxtAudit(q, deps); },
};
