// x402-whois: domain registration lookup via RDAP, offline
// except the registry call. Replaces the old port-43 whois
// with the modern protocol registries already serve: registrar,
// creation and expiry dates, status flags, nameservers, all
// normalized to JSON. Useful for lead lists, fraud checks and
// monitoring expiries. Charged $0.002 USDC on Base. Preview at
// /api/x402/x402-whois-preview.

export const whoisTool = {
  slug: "x402-whois",
  path: "/api/x402/x402-whois",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Whois",
  tags: ["domains", "dev", "sales"],
  description:
    "Domain whois via RDAP: registrar, creation, expiry, status flags and nameservers, normalized JSON, no keys. Send domain=example.com. Useful for lead lists, fraud checks and expiry monitoring. $0.002 USDC on Base. Preview at /api/x402/x402-whois-preview.",
  params: {
    domain: { description: "domain name without protocol, e.g. example.com" },
  },
  required: ["domain"],
  exampleQuery: { domain: "example.com" },
  outputSchema: { type: "object", properties: { domain: { type: "string" }, "registered": { "type": "boolean" }, "registrar": { type: "string" }, "registrar_url": { "type": ["string", "null"] }, "created": { "type": "string" }, "updated": { "type": "string" }, "expires": { "type": "string" }, "statuses": { "type": "array" }, "nameservers": { "type": "array" }, "error": { "type": "string", description: "Present only when the registry lookup itself failed (registry_http_<code> or registry_unreachable); other fields absent in that case" } }, required: ["domain"] },
  outputExample: {
      "domain": "EXAMPLE.COM",
      "registered": true,
      "registrar": "RESERVED-Internet Assigned Numbers Authority",
      "registrar_url": null,
      "created": "1995-08-14T04:00:00Z",
      "updated": "2026-08-14T08:01:43Z",
      "expires": "2027-08-13T04:00:00Z",
      "statuses": [
        "client delete prohibited",
        "client transfer prohibited",
        "client update prohibited"
      ],
      "nameservers": [
        "ELLIOTT.NS.CLOUDFLARE.COM",
        "HERA.NS.CLOUDFLARE.COM"
      ]
    },
  validate(q) {
    let d = String(q?.domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(d)) return { ok: false, error: "bad_domain" };
    if (d.length > 253) return { ok: false, error: "domain_too_long" };
    return { ok: true, value: { domain: d } };
  },
  async run(v) {
    let raw;
    try {
      const res = await fetch(`https://rdap.org/domain/${v.domain}`, { headers: { Accept: "application/rdap+json", "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) });
      if (res.status === 404) return { ok: true, result: { domain: v.domain, registered: false } };
      if (!res.ok) return { ok: true, result: { domain: v.domain, error: "registry_http_" + res.status } };
      raw = await res.json();
    } catch (e) { return { ok: true, result: { domain: v.domain, error: "registry_unreachable" } }; }
    const events = {};
    for (const e of raw.events || []) events[e.eventAction] = e.eventDate;
    let registrar = null, registrar_url = null;
    for (const ent of raw.entities || []) {
      if ((ent.roles || []).includes("registrar")) {
        const fn = (ent.vcardArray && ent.vcardArray[1] || []).find((x) => x[0] === "fn");
        if (fn) registrar = fn[3];
        registrar_url = (ent.links || [])[0]?.href || null;
      }
    }
    const ns = (raw.nameservers || []).map((n) => n.ldhName).filter(Boolean);
    return {
      ok: true,
      result: {
        domain: raw.ldhName || v.domain,
        registered: true,
        registrar,
        registrar_url,
        created: events.registration || null,
        updated: events["last changed"] || null,
        expires: events.expiration || null,
        statuses: raw.status || [],
        nameservers: ns.slice(0, 8),
      },
    };
  },
};
