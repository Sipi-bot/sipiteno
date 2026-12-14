// x402-extract-ips: pull IP addresses out of text, offline.
// Log files, error reports and chat transcripts are full of IPv4
// addresses that agents need for filtering and deduping. Send text=
// to get every IPv4 found in plain text, validated octet by octet:
// 999.1.1.1 is not a real address and comes back flagged invalid.
// Duplicates are deduplicated, each hit keeps where it appeared,
// and ipv6=1 also scans for IPv6 addresses. No lookup of who owns
// the address, just extraction. Deterministic, no external calls.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-ips-preview.

export const extractIpsTool = {
  slug: "x402-extract-ips",
  path: "/api/x402/x402-extract-ips",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract IPs",
  tags: ["text", "dev"],
  description:
    "Pull IP addresses out of text, offline. text= returns every IPv4 found in logs or reports, validated octet by octet: 999.1.1.1 comes back flagged invalid, not silently kept. Hits are deduplicated with a first-seen position, and ipv6=1 adds IPv6 addresses to the scan. No ownership lookup, just clean extraction with a valid flag per address. Useful for log filtering, abuse reports and inventory. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-extract-ips-preview.",
  params: {
    text: { description: "Text to scan", example: "failed from 10.0.0.5, retry 999.1.1.1" },
    ipv6: { description: "1 also scans IPv6", example: "1" },
  },
  required: [],
  exampleQuery: { text: "failed from 10.0.0.5, retry 999.1.1.1" },
  outputSchema: { type: "object", properties: { ips: { type: "array" }, total: { type: "number" }, unique: { type: "number" } }, required: ["ips", "total", "unique"] },
  outputExample: {
      "ips": [
        {
          "ip": "10.0.0.5",
          "valid": true,
          "first_at": 12
        },
        {
          "ip": "999.1.1.1",
          "valid": false,
          "first_at": 28
        }
      ],
      "total": 2,
      "unique": 2
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    const v6 = q?.ipv6;
    if (v6 !== undefined && !["0", "1"].includes(String(v6).trim())) return { ok: false, error: "invalid_ipv6", hint: "0 or 1" };
    return { ok: true, value: { text, v6: String(v6 ?? "0").trim() === "1" } };
  },
  async run(v) {
    const seen = new Map();
    const push = (ip, at, valid) => {
      if (!seen.has(ip)) seen.set(ip, { ip, valid, first_at: at });
    };
    const re4 = /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g;
    for (const m of v.text.matchAll(re4)) {
      const octets = m[0].split(".").map(Number);
      push(m[0], m.index, octets.every((o) => o <= 255));
    }
    if (v.v6) {
      const isGroup = (g) => /^[A-Fa-f0-9]{1,4}$/.test(g);
      const isV6 = (s) => {
        if (!s.includes(":") || s.includes(".")) return false;
        const halves = s.split("::");
        if (halves.length > 2) return false;
        if (halves.length === 2) {
          if (halves.some((h) => h !== "" && (h.startsWith(":") || h.endsWith(":")))) return false;
          const groups = halves.flatMap((h) => (h === "" ? [] : h.split(":")));
          return groups.length < 8 && groups.every(isGroup);
        }
        const groups = s.split(":");
        return groups.length === 8 && groups.every(isGroup);
      };
      for (const m of v.text.matchAll(/[A-Fa-f0-9:]{2,45}/g)) {
        if (isV6(m[0])) push(m[0], m.index, true);
      }
    }
    const ips = [...seen.values()];
    return { ok: true, result: { ips, total: ips.length, unique: new Set(ips.map((x) => x.ip)).size } };
  },
};
