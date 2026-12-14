// x402-base64: encode or decode Base64, offline. Agents moving
// binary-ish payloads through JSON, building data: URLs, or decoding
// webhook/header values need a reliable converter. Send mode=encode or
// mode=decode and text=. Decode validates padding and alphabet and
// reports the decoded byte length. Handles Unicode via UTF-8.
// Deterministic, no network.
// Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-base64-preview.

export const base64Tool = {
  slug: "x402-base64",
  path: "/api/x402/x402-base64",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Base64 Converter",
  tags: ["text", "developer"],
  description:
    "x402 base64 converter: encode or decode Base64, offline. Send mode=encode or mode=decode and text=. Decode validates padding and alphabet, reports decoded byte length. Unicode handled via UTF-8. Input max 5000 chars. Deterministic, no network. $0.002 USDC on Base. Preview at /api/x402/x402-base64-preview.",
  params: {
    mode: { description: "encode or decode", example: "encode" },
    text: { description: "Input text (decoded text for encode, Base64 for decode)", example: "pay per call" },
  },
  required: ["mode", "text"],
  exampleQuery: { mode: "encode", text: "pay per call" },
  outputSchema: { type: "object", properties: { result: { type: "string" }, bytes: { type: "number" } }, required: ["result"] },
  outputExample: {
      "result": "cGF5IHBlciBjYWxs",
      "bytes": 12
    },
  validate(q) {
    const mode = String(q?.mode ?? "");
    const text = String(q?.text ?? "");
    if (mode !== "encode" && mode !== "decode") return { ok: false, error: "mode_must_be_encode_or_decode" };
    if (!text) return { ok: false, error: "missing_text" };
    if (text.length > 5000) return { ok: false, error: "text_too_long" };
    if (mode === "decode" && !/^[A-Za-z0-9+/]*={0,2}$/.test(text.replace(/\s/g, ""))) {
      return { ok: false, error: "invalid_base64" };
    }
    return { ok: true, value: { mode, text } };
  },
  async run(v) {
    if (v.mode === "encode") {
      const b = Buffer.from(v.text, "utf8");
      return { ok: true, result: { result: b.toString("base64"), bytes: b.length } };
    }
    const clean = v.text.replace(/\s/g, "");
    try {
      const b = Buffer.from(clean, "base64");
      const decoded = b.toString("utf8");
      // strict round-trip check: catches truncated or corrupted input that Buffer silently tolerates
      if (Buffer.from(decoded, "utf8").toString("base64").replace(/=+$/, "") !== clean.replace(/=+$/, "")) {
        return { ok: false, status: 400, error: "invalid_base64_padding" };
      }
      return { ok: true, result: { result: decoded, bytes: b.length } };
    } catch (e) {
      return { ok: false, status: 400, error: "invalid_base64" };
    }
  },
};
