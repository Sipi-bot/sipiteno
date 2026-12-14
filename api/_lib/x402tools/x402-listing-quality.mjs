// x402-listing-quality: score an x402 listing draft BEFORE you submit it.
// Builders pay the catalog fee, wait for verification, and get rejected for
// fixable draft problems. Send your draft (name, description, price, example
// query, tags) and I score it 0-100 against the pattern that shipped 30+
// accepted endpoints: description completeness (what it does, price, preview
// link, length 100-500), name clarity, price-tier sanity, example presence,
// tag quality - and return the top fixable issues in priority order.
// Deterministic, no upstream calls. Charged $0.005 USDC on Base.
// Preview at /api/x402/x402-listing-quality-preview.

export const listingQualityTool = {
  slug: "x402-listing-quality",
  path: "/api/x402/x402-listing-quality",
  method: "GET",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno x402 Listing Quality",
  tags: ["x402", "listing", "qa", "shipping"],
  description:
    "Score your x402 listing draft BEFORE you pay and submit. Send name, description, price, example query and tags, and I score it 0-100 against the pattern that shipped 30+ accepted endpoints: description completeness (what it does, price stated, preview link, length), name clarity, price-tier sanity, example presence and tag quality - and get the fixable issues in priority order. Deterministic scoring. Charged immediately. $0.005 USDC on Base. Preview at /api/x402/x402-listing-quality-preview.",
  params: {
    name: { description: "Listing name", example: "Sipiteno x402 Gas Cost Estimate" },
    description: { description: "Listing description text", example: "..." },
    price: { description: "Price in USDC, e.g. 0.005", example: "0.005" },
    example: { description: "Example query string or 'none'", example: "token=coingecko:ethereum" },
    tags: { description: "Comma-separated tags or 'none'", example: "crypto,gas,base" },
  },
  required: ["name", "description", "price"],
  exampleQuery: { name: "My cool tool", description: "does stuff", price: "0.005", example: "none", tags: "none" },
  outputSchema: {
    type: "object",
    properties: { score: { type: "number" }, issues: { type: "array", items: { type: "string" } }, "verdict": { "type": "string" }, "checked": { "type": "array" } },
    required: ["score", "issues"],
  },
  outputExample: {
      "score": 20,
      "verdict": "not ready - fix before paying any listing fee",
      "issues": [
        "description 10 chars - aim 100-500: what it does, the price, when to use it",
        "price not stated in the description - say it, buyers scan for it",
        "no preview or example pointer in the description",
        "name \"My cool tool\" is vague - name it like a buyer would search",
        "no example query - agents and reviewers try the example first",
        "no tags - tags are how buyers find you in search"
      ],
      "checked": [
        "description length",
        "price stated",
        "preview pointer",
        "name clarity",
        "example query",
        "tags",
        "price tier"
      ]
    },
  validate(q) {
    const name = String(q?.name || "").trim();
    const description = String(q?.description || "").trim();
    const price = parseFloat(String(q?.price || ""));
    if (!name) return { ok: false, error: "missing_name" };
    if (!description) return { ok: false, error: "missing_description" };
    if (!(price > 0 && price < 1000)) return { ok: false, error: "invalid_price", hint: "price in USDC, e.g. 0.005" };
    return { ok: true, value: { name, description, price, example: String(q?.example || "none").trim() || "none", tags: String(q?.tags || "none").trim() || "none" } };
  },
  async run(v) {
    const issues = [];
    let score = 100;
    const desc = v.description;
    const dlen = desc.length;
    if (dlen < 100) { score -= 25; issues.push("description " + dlen + " chars - aim 100-500: what it does, the price, when to use it"); }
    else if (dlen > 500) { score -= 15; issues.push("description " + dlen + " chars - over 500, trim it"); }
    if (!/\$?0?\.\d+|\d+\s*USDC|\$\d/.test(desc)) { score -= 10; issues.push("price not stated in the description - say it, buyers scan for it"); }
    if (!/preview|docs|example|try/i.test(desc)) { score -= 8; issues.push("no preview or example pointer in the description"); }
    if (v.name.length < 8 || /^(my|test|new|tool|api)\b/i.test(v.name)) { score -= 12; issues.push('name "' + v.name + '" is vague - name it like a buyer would search'); }
    if (v.example === "none") { score -= 15; issues.push("no example query - agents and reviewers try the example first"); }
    if (v.tags === "none") { score -= 10; issues.push("no tags - tags are how buyers find you in search"); }
    else if (v.tags.split(",").filter((t) => t.trim()).length < 2) { score -= 5; issues.push("only one tag - give 2-4"); }
    if (v.price > 0.05) { score -= 12; issues.push("price " + v.price + " is premium tier - without proof of unique data, undercut at " + Math.max(0.005, Math.round(v.price * 0.7 * 1000) / 1000)); }
    else if (v.price < 0.001) { score -= 5; issues.push("price below the 0.001 floor most catalogs reject"); }
    score = Math.max(0, Math.min(100, score));
    const verdict = score >= 80 ? "ready to submit" : score >= 60 ? "close - fix the top issues first" : "not ready - fix before paying any listing fee";
    return { ok: true, result: { score, verdict, issues, checked: ["description length", "price stated", "preview pointer", "name clarity", "example query", "tags", "price tier"] } };
  },
};
