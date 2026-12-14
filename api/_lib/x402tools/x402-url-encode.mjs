// x402-url-encode: URL percent-encode and decode, offline.
// Agents build query strings and recover mangled links. Send text=
// with mode=encode (default) or decode. component=true (default)
// encodes like encodeURIComponent: reserved characters ?&=/# are
// escaped, so the value is safe inside one query parameter;
// component=false keeps :/?#&= intact for encoding a whole URL path.
// spaces=plus writes spaces as + instead of %20. Decode always
// accepts both %XX and +. Also returns the encoded/decoded length.
// Deterministic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-url-encode-preview.

export const urlEncodeTool = {
  slug: "x402-url-encode",
  path: "/api/x402/x402-url-encode",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 URL Encode",
  tags: ["url", "text", "dev"],
  description:
    "URL percent-encode and decode, offline. text= with mode=encode (default) or decode. component=true (default) escapes ?&=/# so the value is safe inside one query parameter; component=false keeps :/?#&= intact for a whole URL. spaces=plus writes spaces as +. Decode accepts both %XX and +. Returns the transformed string plus its length. For building query strings and recovering mangled links. Deterministic, no external calls. $0.002 USDC on Base. Preview at /api/x402/x402-url-encode-preview.",
  params: {
    text: { description: "The string to encode or decode", example: "hello world&more" },
    mode: { description: "encode (default) or decode", example: "encode" },
    component: { description: "true (default) escapes reserved chars, false keeps :/?#&=", example: "true" },
  },
  required: ["text"],
  exampleQuery: { text: "hello world&more", mode: "encode" },
  outputSchema: { type: "object", properties: { text: { type: "string" }, mode: { type: "string" }, "length": { "type": "number" } }, required: ["text", "mode"] },
  outputExample: {
      "text": "hello%20world%26more",
      "mode": "encode",
      "length": 20
    },
  validate(q) {
    const text = String(q?.text ?? "");
    if (!text.trim()) return { ok: false, error: "missing_text" };
    if (text.length > 50000) return { ok: false, error: "too_long" };
    const mode = String(q?.mode || "encode").toLowerCase();
    if (!["encode", "decode"].includes(mode)) return { ok: false, error: "invalid_mode", hint: "encode or decode" };
    const component = String(q?.component ?? "true").toLowerCase() !== "false";
    const plus = String(q?.spaces || "").toLowerCase() === "plus";
    return { ok: true, value: { text, mode, component, plus } };
  },
  async run(v) {
    let out;
    if (v.mode === "encode") {
      out = v.component ? encodeURIComponent(v.text) : encodeURI(v.text);
      if (v.plus) out = out.replace(/%20/g, "+");
    } else {
      out = v.text.includes("+") ? v.text.replace(/\+/g, "%20") : v.text;
      out = decodeURIComponent(out);
    }
    return { ok: true, result: { text: out, mode: v.mode, length: out.length } };
  },
};
