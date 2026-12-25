// x402-dns-lookup: live DNS records for a host, agents need
// this before scraping, sending mail, or trusting a domain.
// Send host= a domain, types= comma list from A,AAAA,MX,TXT,NS,
//CNAME (default A,AAAA,MX), and spf=true to pull the v=spf1
// record from TXT. Result lists records per type, flags NXDOMAIN
// vs empty, and shows TTLs when the resolver returns them.
// This queries public DNS, not the mail server. Bad hosts or
// types are rejected. Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-dns-lookup-preview.

import dns from "node:dns/promises";

const TYPES = ["A", "AAAA", "MX", "TXT", "NS", "CNAME"];
const RESOLVERS = {
  A: (h) => dns.resolve4(h, { ttl: true }),
  AAAA: (h) => dns.resolve6(h, { ttl: true }),
  MX: (h) => dns.resolveMx(h),
  TXT: (h) => dns.resolveTxt(h),
  NS: (h) => dns.resolveNs(h),
  CNAME: (h) => dns.resolveCname(h),
};

export const dnsLookupTool = {
  slug: "x402-dns-lookup",
  path: "/api/x402/x402-dns-lookup",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 DNS Lookup",
  tags: ["dev", "network", "data"],
  description:
    "Live DNS records for a host: A, AAAA, MX, TXT, NS and CNAME in one call, optional SPF extraction. Agents need this before scraping, sending mail or trusting a domain. Send host= a domain and types= comma list from A,AAAA,MX,TXT,NS,CNAME (default A,AAAA,MX); spf=true pulls the v=spf1 record from TXT. Result lists records per type and flags NXDOMAIN versus empty. Queries public DNS, never the mail server. $0.002 USDC on Base. Preview at /api/x402/x402-dns-lookup-preview.",
  params: {
    host: { description: "Domain to resolve", example: "gmail.com" },
    types: { description: "Comma list of record types", example: "A,MX,TXT" },
    spf: { description: "true = extract v=spf1 from TXT", example: "true" },
  },
  required: ["host"],
  paramAliases: { domain: "host" },
  exampleQuery: { host: "gmail.com", types: "A,MX" },
  outputSchema: { type: "object", properties: { host: { type: "string" }, "nxdomain": { "type": "boolean" }, "records": { "type": "object" } }, required: ["host"] },
  outputExample: {
      "host": "gmail.com",
      "nxdomain": false,
      "records": {
        "A": [
          {
            "address": "172.217.20.69",
            "ttl": 167
          }
        ],
        "MX": [
          {
            "priority": 5,
            "exchange": "gmail-smtp-in.l.google.com"
          },
          {
            "priority": 10,
            "exchange": "alt1.gmail-smtp-in.l.google.com"
          },
          {
            "priority": 20,
            "exchange": "alt2.gmail-smtp-in.l.google.com"
          },
          {
            "priority": 30,
            "exchange": "alt3.gmail-smtp-in.l.google.com"
          },
          {
            "priority": 40,
            "exchange": "alt4.gmail-smtp-in.l.google.com"
          }
        ]
      }
    },
  validate(q) {
    const host = String(q?.host || q?.domain || "").trim().toLowerCase();
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host)) return { ok: false, error: "bad_host" };
    let types = ["A", "AAAA", "MX"];
    if (q?.types !== undefined && q?.types !== "") {
      types = String(q.types).toUpperCase().split(",").map((t) => t.trim()).filter(Boolean);
      if (!types.length || types.some((t) => !TYPES.includes(t))) return { ok: false, error: "bad_types", hint: "A,AAAA,MX,TXT,NS,CNAME" };
      if (types.length > 6) return { ok: false, error: "too_many_types" };
    }
    const spf = q?.spf === "true" || q?.spf === true;
    return { ok: true, value: { host, types, spf } };
  },
  async run(v) {
    let nxdomain = false;
    const records = {};
    const errors = {};
    await Promise.all(v.types.map(async (t) => {
      try {
        const raw = await RESOLVERS[t](v.host);
        if (t === "MX") records.MX = raw.sort((a, b) => a.priority - b.priority).map((r) => ({ priority: r.priority, exchange: r.exchange }));
        else if (t === "TXT") records.TXT = raw.map((chunks) => chunks.join(""));
        else records[t] = raw.map((r) => (typeof r === "object" ? { address: r.address, ttl: r.ttl } : r));
      } catch (e) {
        const code = e && (e.code || "");
        if (code === "ENOTFOUND" || code === "ENODATA") {
          if (code === "ENOTFOUND") nxdomain = true;
          records[t] = [];
        } else errors[t] = String(code || e.message).slice(0, 60);
      }
    }));
    const out = { host: v.host, nxdomain, records };
    if (Object.keys(errors).length) out.errors = errors;
    if (v.spf) {
      const txt = records.TXT || [];
      const spf = txt.find((r) => r.toLowerCase().startsWith("v=spf1"));
      out.spf = spf || null;
    }
    return { ok: true, result: out };
  },
};
