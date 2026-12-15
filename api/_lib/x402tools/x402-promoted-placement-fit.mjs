// x402-promoted-placement-fit: would your listing win agent catalog search?
// Dec 2026 signal: Shopify is adding PAID placements to the catalog AI
// agents search - the marketplace-model moment for agent commerce. When
// promoted slots arrive, only listings with tight keywords, clean titles and
// complete tags can convert the visibility. This tool scores a listing the
// way a search ranker would: keyword breadth, title hygiene, description
// depth, tag coverage - deterministic, no network calls. SaaS analog: ASO /
// Amazon listing optimizers. $0.002 USDC on Base.

const NOISE = ["best", "amazing", "awesome", "ultimate", "world-class", "revolutionary", "greatest", "perfect", "super", "incredible"];

export const promotedPlacementFitTool = {
  slug: "x402-promoted-placement-fit",
  path: "/api/x402/x402-promoted-placement-fit",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Promoted Placement Fit",
  tags: ["x402", "security", "apis"],
  description:
    "x402-promoted-placement-fit: Would your listing win agent catalog search? Shopify just added paid placements to agent catalog search - the promoted-slots moment for agent commerce. This tool scores your listing like a search ranker: keyword breadth, title hygiene (marketing noise penalized), description depth, tag coverage. Send title=, description=, tags= and category= and get a promoted-ready verdict with keyword recommendations. $0.002 USDC on Base.",
  params: {
    title: { description: "Listing title" },
    description: { description: "Listing description" },
    tags: { description: "Comma-separated tags" },
    category: { description: "Catalog category" },
  },
  required: ["title", "description"],
  exampleQuery: {
    title: "x402 quote stability check",
    description: "Verify your x402 402 quote holds across probes: catch payto_changed, price_discrimination and duplicate flags before buyer harnesses do.",
    tags: "x402,security,apis",
    category: "buyer-trust",
  },
  outputSchema: {
    type: "object",
    properties: {
      title: { type: "string" },
      keyword_breadth: { type: "number" },
      title_clean: { type: "boolean" },
      description_len: { type: "number" },
      tags_count: { type: "number" },
      score: { type: "number" },
      promoted_ready: { type: "boolean" },
      checks: { type: "array", items: { type: "object" } },
      fixes: { type: "array", items: { type: "string" } },
      checked_at: { type: "string" },
    },
    required: ["title", "keyword_breadth", "title_clean", "description_len", "tags_count", "score", "promoted_ready", "checks", "fixes", "checked_at"],
  },
  outputExample: {
    title: "best amazing tool",
    keyword_breadth: 1,
    title_clean: false,
    description_len: 40,
    tags_count: 0,
    score: 20,
    promoted_ready: false,
    checks: [
      { check: "keyword_breadth", pass: false, detail: "1 distinct keyword - search rankers need 3+" },
      { check: "title_hygiene", pass: false, detail: "noise words found: best, amazing" },
      { check: "description_depth", pass: false, detail: "40 chars - aim for 120-500" },
      { check: "tag_coverage", pass: false, detail: "0 tags - 3-6 improve retrieval" },
      { check: "category_declared", pass: false, detail: "no category declared" },
    ],
    fixes: ["Add descriptive keywords to the title (what it does, for whom).", "Remove marketing noise words: best, amazing.", "Lengthen the description to 120-500 chars with concrete capability words.", "Add 3-6 tags."],
    checked_at: "2026-12-17T00:00:00.000Z",
  },
  gradeOf(score) {
    if (score >= 90) return "A";
    if (score >= 75) return "B";
    if (score >= 60) return "C";
    if (score >= 40) return "D";
    if (score >= 20) return "E";
    return "F";
  },
  validate(q) {
    const title = typeof q?.title === "string" ? q.title.trim() : "";
    const description = typeof q?.description === "string" ? q.description.trim() : "";
    if (!title) return { ok: false, error: "missing_title", hint: "send title=" };
    if (!description) return { ok: false, error: "missing_description", hint: "send description=" };
    const tags = typeof q?.tags === "string" && q.tags.trim() ? q.tags.split(",").map(s => s.trim()).filter(Boolean) : [];
    const category = typeof q?.category === "string" ? q.category.trim() : "";
    return { ok: true, value: { title, description, tags, category } };
  },
  async run(v) {
    const words = v.title.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter(w => w.length > 2 && !NOISE.includes(w));
    const keyword_breadth = new Set(words).size;
    const noise = NOISE.filter(n => v.title.toLowerCase().includes(n));
    const title_clean = noise.length === 0;
    const description_len = v.description.length;
    const tags_count = v.tags.length;
    const checks = [];
    checks.push({ check: "keyword_breadth", pass: keyword_breadth >= 3, detail: `${keyword_breadth} distinct keyword${keyword_breadth === 1 ? "" : "s"} - search rankers need 3+` });
    checks.push({ check: "title_hygiene", pass: title_clean, detail: title_clean ? "no marketing noise in title" : `noise words found: ${noise.join(", ")}` });
    checks.push({ check: "description_depth", pass: description_len >= 120 && description_len <= 500, detail: `${description_len} chars - aim for 120-500` });
    checks.push({ check: "tag_coverage", pass: tags_count >= 3 && tags_count <= 6, detail: `${tags_count} tag${tags_count === 1 ? "" : "s"} - 3-6 improve retrieval` });
    checks.push({ check: "category_declared", pass: !!v.category, detail: v.category ? `category: ${v.category}` : "no category declared" });
    const score = Math.round((checks.filter(c => c.pass).length / checks.length) * 100);
    const promoted_ready = score >= 80;
    const fixes = [];
    if (keyword_breadth < 3) fixes.push("Add descriptive keywords to the title (what it does, for whom).");
    if (!title_clean) fixes.push(`Remove marketing noise words: ${noise.join(", ")}.`);
    if (description_len < 120) fixes.push("Lengthen the description to 120-500 chars with concrete capability words.");
    else if (description_len > 500) fixes.push("Shorten the description under 500 chars.");
    if (tags_count < 3) fixes.push("Add 3-6 tags agents can match on.");
    else if (tags_count > 6) fixes.push("Trim to 3-6 tags.");
    if (!v.category) fixes.push("Declare a category so catalog search can bucket you.");
    return {
      ok: true,
      result: { title: v.title, keyword_breadth, title_clean, description_len, tags_count, score, promoted_ready, checks, fixes, checked_at: new Date().toISOString() },
    };
  },
};
