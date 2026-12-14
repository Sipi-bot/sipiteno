// x402-extract-macs: pull MAC addresses out of text, offline.
// Network logs, DHCP leases and config dumps mention hardware
// addresses in every local format: aa:bb:cc:dd:ee:ff, AA-BB-...,
// aabbccddeeff and Cisco's aabb.ccdd.eeff. Send text= to get each
// MAC found normalized to lowercase colon-separated form,
// deduplicated, with first-seen position and the raw form as
// written. vendor=1 marks the two locally-administered and
// multicast bits in the first byte so you can spot faked or
// randomized MACs. No vendor-DB lookups, no network.
// Deterministic. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-extract-macs-preview.

export const extractMacsTool = {
  slug: "x402-extract-macs",
  path: "/api/x402/x402-extract-macs",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Extract MACs",
  tags: ["dev", "data"],
  description:
    "Pull MAC addresses out of text, offline. Logs, DHCP leases and dumps write hardware addresses every local way: aa:bb:cc:dd:ee:ff, AA-BB-..., aabbccddeeff and Cisco aabb.ccdd.eeff. text= returns each MAC normalized to lowercase colon form, deduplicated, with first-seen position and the raw form. vendor=1 flags locally-administered and multicast first bytes to spot randomized MACs. No vendor-DB lookups, no network. Deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-extract-macs-preview.",
  params: {
    text: { description: "Text to scan", example: "dhcp: AA-BB-CC-DD-EE-FF leased, alt aabb.ccdd.eeff" },
    vendor: { description: "1 = flag local/multicast bytes", example: "1" },
  },
  required: [],
  exampleQuery: { text: "dhcp: AA-BB-CC-DD-EE-FF leased, alt aabb.ccdd.eeff" },
  outputSchema: { type: "object", properties: { macs: { type: "array" }, count: { type: "number" } }, required: ["macs", "count"] },
  outputExample: {
      "macs": [
        {
          "mac": "aa:bb:cc:dd:ee:ff",
          "raw": "AA-BB-CC-DD-EE-FF",
          "first_at": 6
        }
      ],
      "count": 1
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 1000000) return { ok: false, error: "too_long" };
    const vendor = String(q?.vendor ?? "0").trim() === "1";
    return { ok: true, value: { text, vendor } };
  },
  async run(v) {
    const seen = new Map();
    const hex = "[0-9a-fA-F]";
    const re = new RegExp(`\\b(?:${hex}{2}[:-]){5}${hex}{2}\\b|\\b(?:${hex}{2}){6}\\b|\\b(?:${hex}{4}\\.){2}${hex}{4}\\b`, "g");
    for (const m of v.text.matchAll(re)) {
      const raw = m[0];
      const compact = raw.toLowerCase().replace(/[:.-]/g, "");
      if (!/[:.-]/.test(raw) && !/[a-f]/.test(compact)) continue;
      const mac = compact.match(/.{2}/g).join(":");
      if (seen.has(mac)) continue;
      const first = parseInt(compact.slice(0, 2), 16);
      const flags = [];
      if (v.vendor) {
        if ((first & 0b10) !== 0) flags.push("locally_administered");
        if ((first & 0b01) !== 0) flags.push("multicast");
      }
      seen.set(mac, { mac, raw, first_at: m.index, ...(v.vendor && flags.length ? { flags } : {}) });
    }
    const macs = [...seen.values()];
    return { ok: true, result: { macs, count: macs.length } };
  },
};
