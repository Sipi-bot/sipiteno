// A check counts as a real result only if the backend answered and reached the store for at least one question.
export function isRealResult(result) {
  if (!result || typeof result !== "object" || !Array.isArray(result.questions) || result.questions.length === 0) return false;
  return result.questions.some((q) => q && typeof q === "object" && q.verdict && q.verdict !== "error");
}

// Shared Store Check charge rule for every paid rail (x402 Base, BSC, Celo, Tempo)
// and the free preview: PR #142's isRealResult on the backend answer, extended with
// PR #138's homepage fallback. The homepage fallback is an ALLOW rule, not a
// blocklist: charging requires POSITIVE store evidence (agentic.store_evidence, set
// by detectStoreEvidence in store-agentic-health.mjs after the checklist has read the
// homepage, one product page, /.well-known/ucp, /llms.txt, the sitemap and
// robots.txt). WooCommerce/Shopify markers, product structured data with a named
// product and offer, schema.org Store/OnlineStore, a sampled product page that shows
// a product, or a valid UCP profile are evidence; HTTPS, images, plain WordPress,
// robots.txt, a generic sitemap, llms.txt, privacy/terms links, payment names,
// generic Organization/WebSite JSON-LD and soft-404 pages are NOT. Without positive
// evidence the route returns 424 with charged:false and never settles, on every rail,
// and the preview reports would_charge:false. Existing Shopify billing is preserved:
// real backend answers (isRealResult) still charge on their own.
export function storeCheckWouldCharge(backend, agentic) {
  return Boolean(
    isRealResult(backend) ||
    (agentic && typeof agentic === "object" && agentic.reachable === true && agentic.store_evidence === true),
  );
}
