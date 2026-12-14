// x402-filename-clean: make any filename safe on Windows, macOS and Linux.
// Agents save files, downloads and uploads all day; every OS has its own
// landmines (Windows forbids <>:"/\|?* and reserved names like CON and
// COM1, control chars break terminals, trailing dots get eaten, paths
// overflow). Send the filename and I return a clean version: illegal chars
// replaced, control characters stripped, optional space-to-dash, reserved
// names prefixed, trailing dots and spaces trimmed, and a length cap that
// keeps the extension. Deterministic, no external calls. Charged $0.002
// USDC on Base. Preview at /api/x402/x402-filename-clean-preview.

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

export const filenameCleanTool = {
  slug: "x402-filename-clean",
  path: "/api/x402/x402-filename-clean",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Filename Clean",
  tags: ["files", "dev", "text", "formatting"],
  description:
    "Make any filename safe on Windows, macOS and Linux. Replaces illegal characters (< > : \" / \\ | ? *), strips control characters, replaces spaces with dashes (spaces=dashes=true), prefixes reserved Windows names (CON, PRN, COM1-9, LPT1-9), trims trailing dots and spaces, and caps the length while keeping the extension (max=200). Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-filename-clean-preview.",
  params: {
    name: { description: "Filename to sanitize (no path needed)", example: "report: final%20v2?.pdf" },
    spaces: { description: "true to replace spaces with dashes (default true)", example: "true" },
    max: { description: "Max filename length, keeping the extension (default 200)", example: "200" },
  },
  required: ["name"],
  exampleQuery: { name: "report%3A%20final%20v2%3F.pdf" },
  outputSchema: {
    type: "object",
    properties: { clean: { type: "string" }, changed: { type: "boolean" }, "input": { "type": "string" }, "fixes": { "type": "array" }, "warnings": { "type": "array" } },
    required: ["clean", "changed"],
  },
  outputExample: {
      "input": "report%3A%20final%20v2%3F.pdf",
      "clean": "report%3A%20final%20v2%3F.pdf",
      "changed": false,
      "fixes": [],
      "warnings": []
    },
  validate(q) {
    const name = String(q?.name || "").trim();
    const spaces = String(q?.spaces ?? "true").toLowerCase() !== "false";
    const max = Math.min(Math.max(parseInt(String(q?.max || "200"), 10) || 200, 10), 255);
    if (!name) return { ok: false, error: "missing_name" };
    if (name.length > 2000) return { ok: false, error: "too_long", hint: "up to 2000 chars" };
    return { ok: true, value: { name, spaces, max } };
  },
  async run(v) {
    let s = v.name;
    const fixes = [];
    const warnings = [];
    // split extension
    const dot = s.lastIndexOf(".");
    let base = dot > 0 ? s.slice(0, dot) : s;
    const ext = dot > 0 ? s.slice(dot) : "";
    // strip control characters and path separators
    const before = s;
    s = base.replace(/[\x00-\x1f\x7f\/\\]/g, "") + ext;
    if (/[\x00-\x1f\x7f\/\\]/.test(before)) fixes.push("control_chars");
    if (/[<>:"\/\\|?*]/.test(before)) fixes.push("illegal_chars");
    s = base.replace(/[\x00-\x1f\x7f\/\\]/g, "").replace(/[<>:"\/\\|?*]/g, "-") + ext;
    if (v.spaces && / /.test(s)) { s = s.replace(/ +/g, "-"); fixes.push("spaces_to_dashes"); }
    s = s.replace(/-{2,}/g, "-").replace(/-+\./g, ".");
    // collapse repeated dashes (could appear from illegal char swaps)
    if (RESERVED.test(base.replace(/[\x00-\x1f\x7f\/\\]/g, "").replace(/[<>:"\/\\|?*]/g, "-"))) {
      s = "_" + s;
      fixes.push("reserved_name");
    }
    const trimmed = s.replace(/[. ]+$/, "");
    if (trimmed !== s) { fixes.push("trailing_dots_spaces"); s = trimmed; }
    if (s.replace(ext, "") === "" && ext) { s = "file" + ext; warnings.push("empty base name, prefixed with 'file'"); }
    if (s.length > v.max) {
      const cutExt = ext.length < v.max - 10 ? ext : "";
      s = s.slice(0, v.max - cutExt.length) + cutExt;
      fixes.push("length_capped_" + v.max);
    }
    const out = s.slice(0, 255);
    if (out.length > 254 && !warnings.length) warnings.push("result capped at 255 chars");
    return { ok: true, result: { input: v.name, clean: out, changed: out !== v.name, fixes, warnings } };
  },
};
