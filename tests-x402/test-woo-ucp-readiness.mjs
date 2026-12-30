import assert from "node:assert";
import { auditWooUcpHtml, wooUcpReadinessTool } from "../api/_lib/x402tools/woo-ucp-readiness.mjs";

const docs = {
  ucp: { ok: true, status: 200, final_url: "https://example.com/.well-known/ucp", text: JSON.stringify({ ucp: { version: "2026-04-08" }, services: { shopping: {} } }) },
  sitemap: { ok: true, status: 200, final_url: "https://example.com/wp-sitemap.xml", text: "<sitemapindex></sitemapindex>" },
};
const good = `<html><head><meta property="og:image" content="https://example.com/w.jpg">
<script type="application/ld+json">{"@type":"Product","name":"Widget","brand":{"@type":"Brand","name":"Acme"},"gtin13":"4006381333931","image":"https://example.com/w.jpg","offers":{"@type":"Offer","price":"19.99","priceCurrency":"EUR"}}</script></head>
<body class="single-product"><link rel="stylesheet" href="/wp-content/plugins/woocommerce/assets/css/woocommerce.css"><div class="woocommerce-product-gallery__image"></div>
<p>Pay with Visa or PayPal.</p>
<a href="/refund-policy/">Returns</a><a href="/privacy-policy/">Privacy</a><a href="/terms/">Terms</a><a href="/shipping/">Shipping</a>
</body></html>`;
let r = auditWooUcpHtml(good, "https://example.com/product/widget/", docs);
assert.equal(r.verdict, "pass", "ready product page passes");
assert.equal(r.score, 100, "ready product page scores 100");
assert.ok(r.findings.every((f) => f.status === "pass" && f.evidence), "every finding pass with evidence");

r = auditWooUcpHtml(good, "https://example.com/product/widget/", {
  ucp: { ok: false, status: 404, final_url: "https://example.com/.well-known/ucp", text: "" },
  sitemap: { ok: false, status: 404, final_url: "https://example.com/sitemap.xml", text: "" },
});
assert.equal(r.verdict, "fail", "missing UCP profile fails");
assert.ok(r.issues.some((i) => i.id === "ucp_profile"), "ucp_profile gap present");
assert.ok(r.issues.some((i) => i.id === "sitemap"), "sitemap gap present");

r = auditWooUcpHtml(`<html><body><p>Welcome to our store</p><a href="/privacy/">Privacy</a></body></html>`, "https://example.com/", docs);
assert.equal(r.is_product_page, false, "homepage is not a product page");
for (const id of ["product_price", "product_images", "product_brand", "product_gtin", "payments_visible"]) {
  const f = r.findings.find((x) => x.id === id);
  assert.equal(f.status, "unable_to_check", id + " unable on homepage, never clean or failing");
}
assert.ok(r.issues.some((i) => i.id === "policy_pages"), "missing policy links flagged with evidence search");

assert.equal(wooUcpReadinessTool.validate({ url: "https://169.254.169.254/" }).ok, false, "metadata IP rejected");
assert.equal(wooUcpReadinessTool.validate({ url: "ftp://example.com/" }).ok, false, "non-http(s) URL rejected");
assert.equal(wooUcpReadinessTool.validate({ url: "https://example.com/" }).ok, true, "public https URL accepted");
assert.equal(wooUcpReadinessTool.priceAtomic, 30000, "price $0.03");

const fail = await wooUcpReadinessTool.run(
  { url: "https://example.com/" },
  { fetch: async () => { throw new Error("down"); } },
);
assert.equal(fail.ok, false, "fetch fail returns ok:false");
assert.ok(!("result" in fail) && !fail.verdict, "fetch fail has no verdict: unable is not clean or failing");

console.log("woo-ucp-readiness tests pass");
