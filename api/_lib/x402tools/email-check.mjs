// Email Check: syntax, domain mail setup (MX via DNS-over-HTTPS), disposable/free/role signals, typo fix.
// Never contacts the mailbox (no SMTP probing); says so in every response.
import { doh, cleanDomain } from "./common.mjs";
import { DISPOSABLE } from "./disposable-domains.mjs";
import { editDistance } from "./package-guard.mjs";

const FREE = new Set("gmail.com googlemail.com yahoo.com yahoo.co.uk ymail.com outlook.com hotmail.com hotmail.co.uk live.com msn.com icloud.com me.com mac.com aol.com proton.me protonmail.com pm.me gmx.com gmx.net mail.com yandex.com yandex.ru mail.ru zoho.com fastmail.com hey.com tutanota.com tuta.io".split(" "));
const POPULAR = ["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "aol.com", "proton.me", "protonmail.com", "live.com", "msn.com", "yahoo.co.uk", "hotmail.co.uk", "googlemail.com", "gmx.com", "mail.com"];
const ROLE = new Set("admin administrator info contact sales support help hello office team billing accounts accounting finance hr jobs careers press media marketing noreply no-reply donotreply postmaster webmaster abuse security privacy legal compliance enquiries inquiries service orders booking".split(" "));
const LOCAL_RE = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i;

export function suggestDomain(domain) {
  if (FREE.has(domain)) return null;
  let best = null;
  for (const p of POPULAR) {
    const d = editDistance(domain, p, 2);
    if (d > 0 && d <= (p.length >= 9 ? 2 : 1) && (!best || d < best.d)) best = { d, p };
  }
  return best ? best.p : null;
}
export function parseEmail(raw) {
  const s = String(raw || "").trim();
  if (s.length < 6 || s.length > 254) return null;
  const at = s.lastIndexOf("@");
  if (at < 1) return null;
  const local = s.slice(0, at), domain = cleanDomain(s.slice(at + 1));
  if (!domain || local.length > 64 || !LOCAL_RE.test(local)) return null;
  return { local, domain, address: local + "@" + domain };
}

export const emailCheckTool = {
  slug: "email-check",
  path: "/api/x402/email-check",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Email Check",
  tags: ["email", "verification", "deliverability", "disposable", "spf", "dmarc", "mx", "lead-quality", "outreach"],
  description:
    "Check an e-mail before an agent sends to it or stores it. Validates syntax, looks up the domain's MX records and mail authentication (SPF and DMARC), flags disposable domains (10,000+ listed), free providers and role accounts (info@, sales@), suggests a fix for typo domains (gmial.com) and detects null-MX domains that refuse mail. Does not contact the mailbox. Returns deliverability signal, SPF/DMARC status and reasons. $0.005 USDC on Base. Not charged if DNS cannot be reached.",
  params: { email: { description: "E-mail address to check, e.g. jane@example.com" } },
  required: ["email"],
  exampleQuery: { email: "jane.doe@gmial.com" },
  outputSchema: {
    type: "object",
    properties: { email: { type: "string" }, signal: { type: "string", enum: ["likely_deliverable", "risky", "undeliverable"] }, reasons: { type: "array", items: { type: "string" } }, syntax_valid: { type: "boolean" }, domain: { type: "string" }, "did_you_mean": { "type": "string" }, "mx": { "type": "object" }, "authentication": { "type": "object" }, "disposable": { "type": "boolean" }, "free_provider": { "type": "boolean" }, "role_account": { "type": "boolean" }, "mailbox_probed": { "type": "boolean" }, "checked_at": { "type": "string" }, "sources": { "type": "array" }, "note": { "type": "string" } },
    required: ["email", "signal", "reasons", "syntax_valid"],
  },
  outputExample: {
      "email": "jane.doe@gmial.com",
      "domain": "gmial.com",
      "syntax_valid": true,
      "signal": "risky",
      "reasons": [
        "no_mx_record_only_implicit_a_fallback",
        "disposable_email_domain",
        "possible_typo_domain:gmail.com"
      ],
      "did_you_mean": "jane.doe@gmail.com",
      "mx": {
        "has_mx": false,
        "null_mx": false,
        "records": []
      },
      "authentication": {
        "spf_record": null,
        "dmarc_record": null,
        "spf_present": false,
        "dmarc_present": false
      },
      "disposable": true,
      "free_provider": false,
      "role_account": false,
      "mailbox_probed": false,
      "checked_at": "2026-12-14T12:48:38.490Z",
      "sources": [
        "DNS-over-HTTPS (Cloudflare/Google)",
        "disposable-email-domains (CC0)"
      ],
      "note": "Domain-level checks only. The mailbox itself is never contacted, so a likely_deliverable result is not a guarantee."
    },
  validate(q) {
    const p = parseEmail(q.email);
    if (!p) return { ok: false, error: "invalid_email_syntax", hint: "email=name@domain.tld" };
    return { ok: true, value: p };
  },
  async run(v, { fetch: fetchImpl } = {}) {
    if (!v || typeof v !== "object" || !v.domain || !v.local) {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    const { local, domain, address } = v;
    let mx, a, spf, dmarc;
    try {
      mx = await doh(fetchImpl, domain, "MX");
      a = mx.answers.length ? { answers: [], status: 0 } : await doh(fetchImpl, domain, "A");
    } catch (e) {
      return { ok: false, status: 502, error: "dns_unreachable", note: "DNS could not be reached, so no payment was taken", details: String(e.message || e).slice(0, 100) };
    }
    // SPF and DMARC via the same DoH helper (TXT records), both best-effort
    const txtRecords = async (name) => {
      try {
        const r = await doh(fetchImpl, name, "TXT");
        return r.answers.map((x) => x.data.replace(/^"|"$/g, ""));
      } catch {
        return [];
      }
    };
    [spf, dmarc] = await Promise.all([
      txtRecords(domain).then((t) => t.find((x) => x.toLowerCase().startsWith("v=spf1")) ?? null),
      txtRecords("_dmarc." + domain).then((t) => t.find((x) => x.toLowerCase().startsWith("v=dmarc1")) ?? null),
    ]);
    const records = mx.answers.map((r) => { const [pri, ...h] = r.data.split(" "); return { priority: Number(pri), host: h.join(" ").replace(/\.$/, "") }; }).sort((x, y) => x.priority - y.priority);
    const nullMx = records.length === 1 && records[0].host === "";
    const nx = mx.status === 3;
    const hasMx = records.length > 0 && !nullMx;
    const implicitA = !hasMx && !nullMx && a && a.answers.length > 0;
    const reasons = [];
    const disposable = DISPOSABLE.has(domain) || [...DISPOSABLE].some((d) => domain.endsWith("." + d));
    const free = FREE.has(domain);
    const role = ROLE.has(local.toLowerCase().split("+")[0]);
    const typo = suggestDomain(domain);
    let signal = "likely_deliverable";
    if (nx) { signal = "undeliverable"; reasons.push("domain_does_not_exist"); }
    else if (nullMx) { signal = "undeliverable"; reasons.push("null_mx_domain_does_not_accept_mail"); }
    else if (!hasMx && !implicitA) { signal = "undeliverable"; reasons.push("no_mx_and_no_address_record"); }
    else if (!hasMx && implicitA) { signal = "risky"; reasons.push("no_mx_record_only_implicit_a_fallback"); }
    if (disposable) { if (signal === "likely_deliverable") signal = "risky"; reasons.push("disposable_email_domain"); }
    if (typo) { if (signal === "likely_deliverable") signal = "risky"; reasons.push("possible_typo_domain:" + typo); }
    if (role) { if (signal === "likely_deliverable") signal = "risky"; reasons.push("role_account_not_a_person"); }
    if (free) reasons.push("free_provider");
    const auth = { spf_record: spf, dmarc_record: dmarc, spf_present: !!spf, dmarc_present: !!dmarc };
    if (signal === "likely_deliverable" && !auth.spf_present && !auth.dmarc_present && !free) { signal = "risky"; reasons.push("no_spf_and_no_dmarc_on_domain"); }
    if (signal === "likely_deliverable" && !reasons.length) reasons.push("domain_accepts_mail");
    return { ok: true, result: { email: address, domain, syntax_valid: true, signal, reasons, did_you_mean: typo ? local + "@" + typo : null, mx: { has_mx: hasMx, null_mx: nullMx, records: records.slice(0, 5) }, authentication: auth, disposable, free_provider: free, role_account: role, mailbox_probed: false, checked_at: new Date().toISOString(), sources: ["DNS-over-HTTPS (Cloudflare/Google)", "disposable-email-domains (CC0)"], note: "Domain-level checks only. The mailbox itself is never contacted, so a likely_deliverable result is not a guarantee." } };
  },
};
