// x402-ip-geo: IP geolocation via the keyless ipwho.is
// API. Every agent working with logs, signups or fraud
// checks asks "where is this IP from": country, city, region,
// ASN, timezone and currency in one call, normalized JSON,
// works for IPv4 and IPv6. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-ip-geo-preview.

export const ipGeoTool = {
  slug: "x402-ip-geo",
  path: "/api/x402/x402-ip-geo",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno IP Geo",
  tags: ["network", "dev", "fraud"],
  description:
    "IP geolocation, keyless: country, region, city, lat/lon, timezone, currency, ASN and carrier for any IPv4/IPv6. Send ip=8.8.8.8. Normalized JSON via ipwho.is. Useful for log analysis, signup fraud checks and geo-routing. $0.002 USDC on Base. Preview at /api/x402/x402-ip-geo-preview.",
  params: {
    ip: { description: "IPv4 or IPv6 address" },
  },
  required: ["ip"],
  exampleQuery: { ip: "8.8.8.8" },
  outputSchema: { type: "object", properties: { ip: { type: "string" }, "type": { "type": "string" }, "country": { "type": "string" }, "country_code": { "type": "string" }, "region": { "type": "string" }, "city": { "type": "string" }, "lat": { "type": "number" }, "lon": { "type": "number" }, "postal": { "type": "string" }, "timezone": { "type": "string" }, "utc_offset": { "type": "string" }, "currency": { "type": ["string", "null"] }, "asn": { "type": "number" }, "org": { "type": "string" }, "isp": { "type": "string" } }, required: ["ip"] },
  outputExample: {
      "ip": "8.8.8.8",
      "type": "IPv4",
      "country": "United States",
      "country_code": "US",
      "region": "California",
      "city": "San Jose",
      "lat": 37.3393939,
      "lon": -121.8949553,
      "postal": "95025",
      "timezone": "America/Los_Angeles",
      "utc_offset": "-08:00",
      "currency": null,
      "asn": 15169,
      "org": "Google LLC",
      "isp": "Google LLC"
    },
  validate(q) {
    let ip = String(q?.ip ?? "").trim();
    const v4 = /^(\d{1,3}\.){3}\d{1,3}$/.test(ip) && ip.split(".").every((o) => Number(o) <= 255);
    const v6 = /^[0-9a-fA-F:]{2,45}$/.test(ip) && ip.includes(":");
    if (!v4 && !v6) return { ok: false, error: "bad_ip", hint: "IPv4 like 8.8.8.8 or IPv6" };
    return { ok: true, value: { ip } };
  },
  async run(v) {
    let raw;
    try {
      const res = await fetch(`https://ipwho.is/${v.ip}`, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) return { ok: true, result: { ip: v.ip, error: "provider_http_" + res.status } };
      raw = await res.json();
    } catch (e) { return { ok: true, result: { ip: v.ip, error: "provider_unreachable" } }; }
    if (raw.success === false) return { ok: true, result: { ip: v.ip, error: String(raw.message || "lookup_failed").slice(0, 80) } };
    return {
      ok: true,
      result: {
        ip: raw.ip,
        type: raw.type,
        country: raw.country,
        country_code: raw.country_code,
        region: raw.region,
        city: raw.city,
        lat: raw.latitude,
        lon: raw.longitude,
        postal: raw.postal,
        timezone: raw.timezone?.id || null,
        utc_offset: raw.timezone?.utc || null,
        currency: raw.currency?.code || null,
        asn: raw.connection?.asn || null,
        org: raw.connection?.org || null,
        isp: raw.connection?.isp || null,
      },
    };
  },
};
