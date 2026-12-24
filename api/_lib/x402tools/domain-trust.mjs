// Domain Trust Check: RDAP age/registrar/status + DNS (A, NS, MX, SPF, DMARC, CAA, DNSSEC) -> allow / review / block.
import { doh, fetchJson, cleanDomain, txtValue } from "./common.mjs";

export function parseDmarc(txts) {
  const rec = txts.map(txtValue).find((t) => /^v=DMARC1/i.test(t.trim()));
  if (!rec) return { present: false };
  const tag = (k) => (rec.match(new RegExp("(?:^|;)\\s*" + k + "\\s*=\\s*([^;\\s]+)", "i")) || [])[1] || null;
  return { present: true, policy: (tag("p") || "").toLowerCase() || null, subdomain_policy: (tag("sp") || "").toLowerCase() || null, pct: tag("pct") ? Number(tag("pct")) : 100, has_rua: /(?:^|;)\s*rua\s*=/i.test(rec), record: rec.slice(0, 300) };
}
export function parseSpf(txts) {
  const rec = txts.map(txtValue).find((t) => /^v=spf1\b/i.test(t.trim()));
  if (!rec) return { present: false };
  const all = (rec.match(/\s([~\-+?]?)all\b/i) || [])[1];
  return { present: true, all: all === undefined ? null : all === "" ? "+" : all, record: rec.slice(0, 300) };
}
export function rdapSummary(j) {
  if (!j || typeof j !== "object") return null;
  const ev = (a) => ((j.events || []).find((e) => e.eventAction === a) || {}).eventDate || null;
  const registrar = ((j.entities || []).find((e) => (e.roles || []).includes("registrar")) || {}).vcardArray;
  let registrarName = null;
  if (registrar && Array.isArray(registrar[1])) { const fn = registrar[1].find((x) => x[0] === "fn"); registrarName = fn ? fn[3] : null; }
  return { registered: ev("registration"), expires: ev("expiration"), last_changed: ev("last changed"), status: j.status || [], registrar: registrarName, nameservers: (j.nameservers || []).map((n) => String(n.ldhName || "").toLowerCase()).filter(Boolean).slice(0, 6) };
}
export function decide(f, now = Date.now()) {
  const block = [], review = [], info = [];
  const age = f.rdap && f.rdap.registered ? Math.floor((now - Date.parse(f.rdap.registered)) / 86400e3) : null;
  if (f.nxdomain) block.push("domain_does_not_exist");
  const st = (f.rdap && f.rdap.status || []).join(" ").toLowerCase();
  if (/pending ?delete|redemption/.test(st)) block.push("domain_pending_deletion");
  if (/client ?hold|server ?hold/.test(st)) block.push("domain_on_hold_not_resolving");
  if (age !== null && age < 30) review.push("registered_under_30_days_ago");
  else if (age !== null && age < 180) info.push("registered_under_180_days_ago");
  if (f.rdap && f.rdap.expires) { const left = Math.floor((Date.parse(f.rdap.expires) - now) / 86400e3); if (left < 0) block.push("registration_expired"); else if (left < 30) review.push("registration_expires_within_30_days"); }
  if (!f.rdap) info.push("rdap_unavailable_for_this_tld");
  if (!f.nxdomain && !f.has_address && !f.has_mx) review.push("no_address_or_mail_records");
  if (!f.mx.has_mx && !f.nxdomain) info.push("no_mx_records");
  if (f.mx.has_mx) {
    if (!f.spf.present) review.push("no_spf_record");
    else if (f.spf.all === "+" || f.spf.all === "?") review.push("spf_allows_any_sender");
    if (!f.dmarc.present) review.push("no_dmarc_record");
    else if (f.dmarc.policy === "none") info.push("dmarc_policy_none_monitoring_only");
  }
  if (!f.dnssec) info.push("dnssec_not_validated");
  const verdict = block.length ? "block" : review.length ? "review" : "allow";
  return { verdict, flags: { block, review, info }, age_days: age };
}

export const domainTrustTool = {
  slug: "domain-trust",
  path: "/api/x402/domain-trust",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno Domain Trust Check",
  tags: ["domain", "rdap", "whois", "dns", "dmarc", "spf", "phishing", "due-diligence"],
  description:
    "Check a domain before an agent emails it, pays it or trusts its content. Returns registration age, registrar, expiry and status (RDAP), nameservers, address and MX records, SPF and DMARC policy, CAA and DNSSEC validation, then an allow, review or block verdict with the reasons (new registration, on hold, expired, no mail auth). $0.01 USDC on Base. Not charged if DNS cannot be reached.",
  params: { domain: { description: "Domain name, e.g. example.com", pattern: "^[a-zA-Z0-9.-]+$" } },
  required: ["domain"],
  exampleQuery: { domain: "example.com" },
  outputSchema: {
    type: "object",
    properties: { domain: { type: "string" }, verdict: { type: "string", enum: ["allow", "review", "block"] }, flags: { type: "object" }, age_days: { type: ["integer", "null"] }, dns: { type: "object" }, rdap: { type: ["object", "null"] }, "checked_at": { "type": "string" }, "sources": { "type": "array" }, "note": { "type": "string" } },
    required: ["domain", "verdict", "flags"],
  },
  outputExample: { domain: "example.com", checked_at: "2026-12-04T08:00:00.000Z", verdict: "review", flags: { block: [], review: ["no_spf_record"], info: ["dnssec_not_validated"] }, age_days: 11100, rdap: { registered: "1995-08-14T04:00:00Z", expires: "2026-08-13T04:00:00Z", registrar: "RESERVED-Internet Assigned Numbers Authority", status: ["client delete prohibited"], nameservers: ["a.iana-servers.net"] }, dns: { has_address: true, nameservers: ["a.iana-servers.net"], mx: { has_mx: false, records: [] }, spf: { present: false }, dmarc: { present: false }, caa: [], dnssec_validated: false }, sources: ["RDAP via rdap.org", "DNS-over-HTTPS"], note: "Signals, not a guarantee of safety." },
  validate(q) {
    const d = cleanDomain(q.domain);
    if (!d) return { ok: false, error: "invalid_domain", hint: "domain=example.com" };
    return { ok: true, value: { domain: d } };
  },
  async run({ domain }, { fetch: fetchImpl, lookup }) {
    let A, MX, NS, TXT, DM, CAA;
    try {
      [A, MX, NS, TXT, DM, CAA] = await Promise.all([doh(fetchImpl, domain, "A"), doh(fetchImpl, domain, "MX"), doh(fetchImpl, domain, "NS"), doh(fetchImpl, domain, "TXT"), doh(fetchImpl, "_dmarc." + domain, "TXT"), doh(fetchImpl, domain, "CAA")]);
    } catch (e) {
      return { ok: false, status: 502, error: "dns_unreachable", note: "DNS could not be reached, so no payment was taken", details: String(e.message || e).slice(0, 100) };
    }
    let rdap = null;
    try { const r = await fetchJson(fetchImpl, "https://rdap.org/domain/" + encodeURIComponent(domain), { timeout: 9000, headers: { Accept: "application/rdap+json, application/json" }, lookup }); if (r.status === 200) rdap = rdapSummary(r.json); } catch { /* optional */ }
    const mxRecords = MX.answers.map((r) => { const [pri, ...h] = r.data.split(" "); return { priority: Number(pri), host: h.join(" ").replace(/\.$/, "") }; }).sort((a, b) => a.priority - b.priority);
    const nullMx = mxRecords.length === 1 && mxRecords[0].host === "";
    const f = {
      nxdomain: A.status === 3,
      has_address: A.answers.length > 0,
      has_mx: mxRecords.length > 0 && !nullMx,
      mx: { has_mx: mxRecords.length > 0 && !nullMx, null_mx: nullMx, records: mxRecords.slice(0, 5) },
      spf: parseSpf(TXT.answers.map((a) => a.data)),
      dmarc: parseDmarc(DM.answers.map((a) => a.data)),
      dnssec: A.ad || MX.ad || NS.ad,
      rdap,
    };
    const d = decide(f);
    return { ok: true, result: { domain, checked_at: new Date().toISOString(), verdict: d.verdict, flags: d.flags, age_days: d.age_days, rdap, dns: { has_address: f.has_address, nameservers: NS.answers.map((n) => n.data.replace(/\.$/, "")).slice(0, 6), mx: f.mx, spf: f.spf, dmarc: f.dmarc, caa: CAA.answers.map((c) => c.data).slice(0, 4), dnssec_validated: Boolean(f.dnssec) }, sources: ["RDAP via rdap.org", "DNS-over-HTTPS (Cloudflare/Google)"], note: "Signals, not a guarantee of safety." } };
  },
};
