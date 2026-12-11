// x402-byte-size: convert byte sizes and size strings both
// ways, offline. Configs, disk reports and API payloads carry
// "1.5 GB", "512 MiB", "2048 KB" or raw counts. Send bytes= (a
// count) to get it humanized in SI (GB, base 1000) and binary
// (GiB, base 1024) units, or size= (a string like "1.5 GB") to
// get the exact byte count with the unit and base detected.
// Ambiguous units (KB) read as SI per common tool convention.
// No network, deterministic.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-byte-size-preview.

export const byteSizeTool = {
  slug: "x402-byte-size",
  path: "/api/x402/x402-byte-size",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Byte Size",
  tags: ["data", "text"],
  description:
    "Convert byte sizes and size strings both ways, offline. Configs, disk reports and API payloads carry 1.5 GB, 512 MiB, 2048 KB or raw counts. Send bytes= (a count) to get it humanized in SI (GB, base 1000) and binary (GiB, base 1024) units, or size= (a string like 1.5 GB) to get the exact byte count with the unit and base detected. Ambiguous units read as SI per common tool convention. No network, deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-byte-size-preview.",
  params: {
    bytes: { description: "Byte count to humanize", example: "1536000000" },
    size: { description: "Size string to parse", example: "1.5 GB" },
  },
  required: [],
  exampleQuery: { bytes: "1536000000" },
  outputSchema: { type: "object", properties: { si: { type: "string" }, binary: { type: "string" }, bytes: { type: "number" } }, required: ["bytes"] },
  outputExample: { si: "1.54 GB", binary: "1.43 GiB", bytes: 1536000000 },
  validate(q) {
    if (q?.bytes !== undefined && q?.bytes !== "") {
      const n = Number(q.bytes);
      if (!Number.isFinite(n) || n < 0) return { ok: false, error: "bad_bytes" };
      return { ok: true, value: { bytes: n } };
    }
    const size = String(q?.size ?? "");
    if (!size.trim()) return { ok: false, error: "missing_input" };
    if (!/^\s*[\d.]+\s*[a-zA-Z]{1,5}\s*$/.test(size)) return { ok: false, error: "bad_size" };
    return { ok: true, value: { size } };
  },
  async run(v) {
    const SI = [["B", 1], ["KB", 1e3], ["MB", 1e6], ["GB", 1e9], ["TB", 1e12], ["PB", 1e15]];
    const BIN = [["B", 1], ["KiB", 1024], ["MiB", 1024 ** 2], ["GiB", 1024 ** 3], ["TiB", 1024 ** 4], ["PiB", 1024 ** 5]];
    const human = (n, units) => {
      let u = units[0];
      for (const [name, mult] of units) if (n >= mult) u = [name, mult];
      const val = Math.round((n / u[1]) * 100) / 100;
      return `${val} ${u[0]}`;
    };
    if (v.bytes !== undefined) {
      const n = v.bytes;
      return { ok: true, result: { bytes: n, si: human(n, SI), binary: human(n, BIN) } };
    }
    const m = v.size.trim().match(/^([\d.]+)\s*([a-zA-Z]{1,5})$/);
    const val = parseFloat(m[1]);
    let unit = m[2];
    const canon = { K: "KB", M: "MB", G: "GB", T: "TB", P: "PB", KB: "KB", MB: "MB", GB: "GB", TB: "TB", PB: "PB" };
    const bin = { KIB: "KiB", MIB: "MiB", GIB: "GiB", TIB: "TiB", PIB: "PiB", KI: "KiB", MI: "MiB", GI: "GiB" };
    const upper = unit.toUpperCase();
    let base = 1000, name = canon[unit.toUpperCase()] || null;
    if (!name && bin[upper]) { name = bin[upper]; base = 1024; }
    if (!name) return { ok: true, result: { error: "unknown_unit", unit } };
    const entry = (base === 1000 ? SI : BIN).find(([n]) => n === name);
    const bytes = Math.round(val * entry[1]);
    return { ok: true, result: { bytes, si: human(bytes, SI), binary: human(bytes, BIN), parsed_unit: name, base } };
  },
};
