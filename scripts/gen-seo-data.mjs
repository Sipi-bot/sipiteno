// gen-seo-data.mjs (SWE, 16 Dec 2026): writes src/data/x402-seo.json from the paid tool registry
// so React pages (homepage, /pricing) render the same count and prices as the static pages.
import { writeFileSync, mkdirSync } from "node:fs";
import { toolFacts, pageSlugFor } from "./seo-facts.mjs";
const f = toolFacts();
const out = {
  count: f.count,
  minPrice: f.minPrice,
  maxPrice: f.maxPrice,
  tools: f.tools.map((t) => ({ slug: t.slug, page: pageSlugFor(t), name: t.name, price: t.price, priceAtomic: t.priceAtomic, path: t.path })),
};
mkdirSync("src/data", { recursive: true });
writeFileSync("src/data/x402-seo.json", JSON.stringify(out, null, 1) + "\n");
console.log(`seo-data: ${out.count} paid tools, ${out.minPrice}-${out.maxPrice}`);
