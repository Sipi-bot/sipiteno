// x402-byte-size: humanize or parse byte sizes, offline.
// Agents quote file uploads, API payload limits and memory numbers and
// keep writing "1536000 bytes" or wrong units. Send bytes= (number) to
// humanize: base=1000 (default, kB/MB/GB) or base=1024 (KiB/MiB/GiB),
// precision=1 decimal (0-6). Send size= (string like "1.5MB", "512kib",
// "2 GiB") to parse back into bytes, honoring base for KB vs KiB.
// Deterministic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-byte-size-preview.

const D1000 = ["B", "kB", "MB", "GB", "TB", "PB"];
const D1024 = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];

export const byteSizeTool = {
  slug: "x402-byte-size",
  path: "/api/x402/x402-byte-size",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Byte Size",
  tags: ["dev", "numbers", "files"],
  description:
    "Humanize or parse byte sizes, offline. Send bytes= (number) to humanize: base=1000 (default, kB/MB/GB) or base=1024 (KiB/MiB/GiB), precision=1 decimal (0-6). Send size= (string like \"1.5MB\", \"512kib\", \"2 GiB\") to parse back into bytes, honoring base for KB vs KiB. For uploads, payload limits and memory numbers. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-byte-size-preview.",
  params: {
    bytes: { description: "Number of bytes to humanize", example: "1536000" },
    size: { description: "Size string to parse (use this OR bytes)", example: "1.5MB" },
    base: { description: "1000 (default) or 1024", example: "1000" },
    precision: { description: "Decimals 0-6, default 1", example: "1" },
  },
  required: [],
  exampleQuery: { bytes: "1536000" },
  outputSchema: {
    type: "object",
    properties: { readable: { type: "string" }, bytes: { type: "number" }, base: { type: "number" } },
    required: ["readable", "bytes"],
  },
  outputExample: {
      "readable": "1.5 MB",
      "bytes": 1536000,
      "base": 1000
    },
  validate(q) {
    const base = parseInt(q?.base, 10) || 1000;
    if (![1000, 1024].includes(base)) return { ok: false, error: "invalid_base", hint: "1000 or 1024" };
    const baseExplicit = q?.base !== undefined && String(q.base).trim() !== "";
    let precision = parseInt(q?.precision, 10);
    if (isNaN(precision)) precision = 1;
    if (precision < 0 || precision > 6) return { ok: false, error: "invalid_precision", hint: "0..6" };
    const sizeRaw = String(q?.size || "").trim();
    const bytesRaw = sizeRaw ? undefined : q?.bytes;
    let bytes = null;
    if (bytesRaw !== undefined && bytesRaw !== null && String(bytesRaw).trim() !== "") {
      bytes = Number(bytesRaw);
      if (!isFinite(bytes) || bytes < 0) return { ok: false, error: "invalid_bytes" };
    } else if (!sizeRaw) return { ok: false, error: "missing_input", hint: "send bytes= or size=" };
    if (sizeRaw.length > 40) return { ok: false, error: "invalid_size" };
    return { ok: true, value: { bytes, sizeRaw, base, precision, baseExplicit } };
  },
  async run(v) {
    let bytes;
    if (v.bytes !== null) bytes = v.bytes;
    else {
      const m = v.sizeRaw.replace(/,/g, "").match(/^\s*([\d.]+)\s*([kmgtpe]?i?b?)\s*$/i);
      if (!m) return { ok: true, result: { readable: null, bytes: null, error: "unparsable", hint: "formats: 1536000 | 1.5MB | 512kib | 2 GiB" } };
      const num = parseFloat(m[1]);
      const unit = m[2].toLowerCase();
      const pow = { b: 0, k: 1, m: 2, g: 3, t: 4, p: 5, "": 0 }[unit.replace(/i?b?$/, "") || "b"];
      const isIec = unit.includes("i");
      bytes = num * Math.pow(isIec ? 1024 : 1000, pow);
      bytes = Math.round(bytes);
      if (isIec && !v.baseExplicit) v.base = 1024;
    }
    const units = v.base === 1024 ? D1024 : D1000;
    let idx = 0;
    let n = bytes;
    while (n >= v.base && idx < units.length - 1) { n /= v.base; idx++; }
    const readable = idx === 0 ? bytes + " B" : n.toFixed(v.precision) + " " + units[idx];
    return { ok: true, result: { readable, bytes, base: v.base } };
  },
};
