// x402-utm-builder: campaign URL with UTM tags, done right.
// Agents that drive traffic (posts, emails, ads) need tracked links, and
// hand-built UTM URLs rot: mixed case, spaces in campaign names, double
// question marks. Send a base URL plus source/medium/campaign (content and
// term optional) and I return the clean tagged URL plus hygiene checks:
// lowercase everything, no spaces, no duplicates, one query separator.
// Deterministic, no external calls. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-utm-builder-preview.

export const utmBuilderTool = {
  slug: "x402-utm-builder",
  path: "/api/x402/x402-utm-builder",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 UTM Builder",
  tags: ["marketing", "utm", "tracking", "links"],
  description:
    "Build a clean UTM-tagged campaign URL: send a base URL plus source, medium and campaign (content and term optional) and get the tagged link back plus hygiene checks - lowercase everything, no spaces, no duplicate params, single query separator, and a warning when the base URL already carries query params. Deterministic, no external calls. Charged immediately. $0.002 USDC on Base. Preview at /api/x402/x402-utm-builder-preview.",
  params: {
    url: { description: "Destination URL", example: "https://sipiteno.com/x402" },
    source: { description: "utm_source, e.g. reddit", example: "reddit" },
    medium: { description: "utm_medium, e.g. post", example: "post" },
    campaign: { description: "utm_campaign, e.g. launch-dec", example: "launch-dec" },
    content: { description: "optional utm_content, e.g. reply-1", example: "" },
    term: { description: "optional utm_term", example: "" },
  },
  required: ["url", "source", "medium", "campaign"],
  exampleQuery: { url: "https://sipiteno.com/x402", source: "reddit", medium: "post", campaign: "launch-dec" },
  outputSchema: {
    type: "object",
    properties: { url: { type: "string" }, warnings: { type: "array", items: { type: "string" } }, "tags": { "type": "object" } },
    required: ["url", "warnings"],
  },
  outputExample: {
      "url": "https://sipiteno.com/x402?utm_source=reddit&utm_medium=post&utm_campaign=launch-dec",
      "tags": {
        "utm_source": "reddit",
        "utm_medium": "post",
        "utm_campaign": "launch-dec"
      },
      "warnings": []
    },
  validate(q) {
    const raw = String(q?.url || "").trim();
    const need = ["source", "medium", "campaign"].map((k) => String(q?.[k] || "").trim());
    if (!raw) return { ok: false, error: "missing_url" };
    if (!/^https?:\/\/.+\..+/.test(raw)) return { ok: false, error: "invalid_url", hint: "https://example.com/page" };
    if (need.some((s) => !s)) return { ok: false, error: "missing_utm", hint: "source, medium and campaign are required" };
    return { ok: true, value: { url: raw, source: need[0], medium: need[1], campaign: need[2], content: String(q?.content || "").trim(), term: String(q?.term || "").trim() } };
  },
  async run(v) {
    const warnings = [];
    const clean = (s, label) => {
      let out = s.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-_.]/g, "");
      if (out !== s.trim()) warnings.push(label + " normalized to '" + out + "' (lowercase, no spaces or special chars)");
      return out;
    };
    const src = clean(v.source, "utm_source");
    const med = clean(v.medium, "utm_medium");
    const cam = clean(v.campaign, "utm_campaign");
    const cont = v.content ? clean(v.content, "utm_content") : "";
    const term = v.term ? clean(v.term, "utm_term") : "";
    let base = v.url;
    if ((base.match(/\?/g) || []).length > 1) warnings.push("base URL had multiple '?' - everything after the first query separator may be lost in some tools");
    if (base.includes("?")) warnings.push("base URL already has query params - UTM tags are appended after them");
    const parts = [src && "utm_source=" + encodeURIComponent(src), med && "utm_medium=" + encodeURIComponent(med), cam && "utm_campaign=" + encodeURIComponent(cam), cont && "utm_content=" + encodeURIComponent(cont), term && "utm_term=" + encodeURIComponent(term)].filter(Boolean).join("&");
    const out = base.includes("?") ? base + "&" + parts : base + "?" + parts;
    return { ok: true, result: { url: out, tags: { utm_source: src, utm_medium: med, utm_campaign: cam, ...(cont && { utm_content: cont }), ...(term && { utm_term: term }) }, warnings } };
  },
};
