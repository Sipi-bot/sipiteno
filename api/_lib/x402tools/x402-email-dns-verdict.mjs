// x402-email-dns-verdict: premium verdict on "can this domain send mail
// that agents and providers will trust?" Agents send notifications and
// invoices as their users' domain and bounce or spam-file without knowing
// why. Probes DNS over HTTPS: SPF record at the root, DMARC policy at
// _dmarc, and DKIM selectors (google, selector1, selector2, default, k1,
// mail) under _domainkey. One pass / warn / fail answer: missing SPF or
// no DMARC record fails; p=none DMARC warns; DKIM is informational -
// selectors are a convention, absence is not proof of absence.
// Charged only when DNS answers. $0.05 USDC on Base.
// Preview at /api/x402/x402-email-dns-verdict-preview.

const DOH = "https://dns.google/resolve?name=";
const SELECTORS = ["google", "selector1", "selector2", "default", "k1", "mail"];

async function dnsQuery(f, name, type) {
  try {
    const r = await f(DOH + encodeURIComponent(name) + "&type=" + type, { headers: { Accept: "application/dns-json", "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0" }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) return { checked: false, reason: "doh_http_" + r.status };
    const d = await r.json();
    if (d.Status !== 0 && d.Status !== 3) return { checked: false, reason: "dns_status_" + d.Status };
    const answers = (d.Answer || []).filter((a) => a.type === (type === "TXT" ? 16 : type === "CNAME" ? 5 : type === "MX" ? 15 : 16)).map((a) => String(a.data).replace(/^"|"$/g, "").replace(/"\s+"/g, ""));
    return { checked: true, records: answers, nxdomain: d.Status === 3 };
  } catch (e) {
    return { checked: false, reason: "dns_unreachable_" + String((e && e.message) || e).slice(0, 40) };
  }
}

export function emailDnsVerdict(now, spf, dmarc, dkim) {
  const reasons = [];
  let verdict = "pass";
  let confidence = "high";

  if (!spf.checked) { verdict = "warn"; confidence = "low"; reasons.push("SPF could not be checked: " + (spf.reason || "dns error")); }
  else {
    const rec = spf.records.find((r) => r.toLowerCase().startsWith("v=spf1"));
    if (!rec) { verdict = "fail"; reasons.push("no SPF record at the domain root - receivers cannot tell who may send"); }
    else if ((rec.match(/all$/i) || [])[0] === "-all") reasons.push("SPF present with hard fail (-all)");
    else if (rec) reasons.push("SPF present: " + rec.slice(0, 60));
  }

  let policy = null;
  if (!dmarc.checked) { verdict = verdict === "pass" ? "warn" : verdict; confidence = verdict === "fail" ? confidence : "low"; reasons.push("DMARC could not be checked: " + (dmarc.reason || "dns error")); }
  else {
    const rec = dmarc.records.find((r) => r.toLowerCase().startsWith("v=dmarc1"));
    if (!rec) { verdict = "fail"; reasons.push("no DMARC record at _dmarc - spoofed mail from this domain is accepted by default"); }
    else {
      const p = (rec.match(/p=([a-z]+)/i) || [])[1] || "none";
      policy = p;
      if (p === "none") { verdict = verdict === "fail" ? "fail" : "warn"; reasons.push("DMARC present but p=none - monitoring only, spoofing is not blocked"); }
      else reasons.push("DMARC present with p=" + p);
    }
  }

  const foundSel = (dkim.selectors || []).filter((s) => s.found);
  reasons.push(foundSel.length ? "DKIM selector found: " + foundSel.map((s) => s.selector).join(", ") : "no DKIM record on the common selectors tried (" + SELECTORS.join(", ") + ") - DKIM may still exist under a private selector, absence here is not proof of absence");

  const bottom = verdict === "pass"
    ? "SPF and DMARC are in place; mail from this domain starts from a trusted baseline. DKIM selectors beyond the common ones cannot be ruled out."
    : verdict === "warn"
      ? "Partial protection: fix the flagged gap before sending anything that must land in the inbox."
      : "Do not send from this domain yet: receivers cannot authenticate its mail, so delivery will be unstable.";

  return { verdict, confidence, policy, reasons, bottom_line: bottom, checked_at: new Date(now).toISOString() };
}

export const emailDnsVerdictTool = {
  slug: "x402-email-dns-verdict",
  path: "/api/x402/x402-email-dns-verdict",
  method: "GET",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno x402 Email DNS Verdict",
  tags: ["email", "dns", "spf", "dmarc", "dkim", "verdict", "agents"],
  description:
    "Premium verdict before an agent sends mail as a domain: live DNS over HTTPS probes for SPF at the root, DMARC policy at _dmarc (p=none warns) and DKIM on common selectors. One pass / warn / fail answer with records, reasons and a plain-English bottom line; unverifiable checks degrade honestly instead of passing. Charged only when DNS answers. $0.05 USDC on Base. Preview at /api/x402/x402-email-dns-verdict-preview.",
  params: {
    domain: { description: "Domain to check, e.g. acme.com", example: "gmail.com" },
  },
  required: ["domain"],
  exampleQuery: { domain: "gmail.com" },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["pass", "warn", "fail"] },
      confidence: { type: "string", enum: ["high", "medium", "low"] },
      domain: { type: "string" },
      spf: { type: "object" },
      dmarc: { type: "object" },
      dkim: { type: "object" },
      policy: { type: "string" },
      reasons: { type: "array", items: { type: "string" } },
      reason: { type: "string" },
      bottom_line: { type: "string" },
      headline: { type: "string" },
      sources: { type: "array", items: { type: "string" } },
      checked_at: { type: "string" },
    },
    required: ["verdict", "confidence", "domain", "spf", "dmarc", "dkim", "reasons", "bottom_line", "headline", "checked_at"],
  },
  outputExample: {
    verdict: "pass",
    confidence: "high",
    domain: "gmail.com",
    headline: "pass (high confidence): gmail.com - SPF and DMARC in place",
    bottom_line: "SPF and DMARC are in place; mail from this domain starts from a trusted baseline.",
    reasons: ["SPF present with hard fail (-all)", "DMARC present with p=quarantine"],
    spf: { present: true, policy: "-all" },
    dmarc: { present: true, policy: "quarantine" },
    dkim: { present: true },
    checked_at: "2026-12-23T00:00:00.000Z",
  },
  validate(q) {
    const raw = String(q?.domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!raw) return { ok: false, error: "DOMAIN_REQUIRED", hint: "?domain=example.com" };
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(raw)) return { ok: false, error: "DOMAIN_INVALID", hint: "bare domain like example.com" };
    return { ok: true, value: { domain: raw } };
  },
  async run(v, { fetch: fetchImpl } = {}) {
    const f = fetchImpl || fetch;
    const now = Date.now();
    const [spf, dmarc, ...dkimResults] = await Promise.all([
      dnsQuery(f, v.domain, "TXT"),
      dnsQuery(f, "_dmarc." + v.domain, "TXT"),
      ...SELECTORS.map((sel) => dnsQuery(f, sel + "._domainkey." + v.domain, "TXT")),
    ]);
    // Fail closed (2 Jan 2027 API quality sweep): "Charged only when DNS answers".
    if (!spf.checked && !dmarc.checked && dkimResults.every((r) => !r.checked)) {
      return { ok: false, status: 502, error: "dns_unreachable", note: "no payment was taken", hint: "DNS over HTTPS did not answer; retry later" };
    }
    const dkim = { selectors: dkimResults.map((r, i) => ({ selector: SELECTORS[i], found: r.checked && r.records.some((x) => x.includes("p=") || x.includes("k=")), records: r.checked ? r.records.slice(0, 1) : [], reason: r.checked ? null : r.reason })) };
    const out = emailDnsVerdict(now, spf, dmarc, dkim);
    const firstSpf = spf.checked ? spf.records.find((r) => r.toLowerCase().startsWith("v=spf1")) : null;
    return {
      ok: true,
      result: {
        ...out,
        domain: v.domain,
        spf: { checked: spf.checked, record: firstSpf || null, reason: spf.checked ? null : spf.reason },
        dmarc: { checked: dmarc.checked, record: dmarc.checked ? (dmarc.records.find((r) => r.toLowerCase().startsWith("v=dmarc1")) || null) : null, reason: dmarc.checked ? null : dmarc.reason },
        dkim,
        headline: `${out.verdict} (${out.confidence} confidence): ${v.domain}${out.policy ? ` - DMARC p=${out.policy}` : ""}`,
        reason: out.reasons.join("; "),
        sources: ["dns.google DoH"],
      },
    };
  },
};
