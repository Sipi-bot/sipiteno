import assert from "node:assert/strict";
import dns from "node:dns";
import { readFileSync } from "node:fs";
import vm from "node:vm";

let networkCalls = 0;
globalThis.fetch = async () => { networkCalls++; throw new Error("network disabled in tests"); };
dns.promises.lookup = async () => { networkCalls++; throw new Error("DNS disabled in tests"); };

const { runAgentFriction, _resetAgentFrictionRateLimit, AGENT_FRICTION_UA } = await import("../api/_lib/agent-friction.mjs");
const { default: handler } = await import("../api/agent-friction.mjs");

const BASE = "https://shop.example.com";
const lookup = async () => [{ address: "93.184.216.34", family: 4 }];
const html = (body, status = 200, headers = {}) => new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", ...headers } });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const redirect = (location, status = 302) => new Response(null, { status, headers: { location } });

function product({ price = "25.00", availability = "https://schema.org/InStock", shipping = { deliveryTime: { name: "2 days" } }, extra = "" } = {}) {
  const offer = { "@type": "Offer" };
  if (price !== null) offer.price = price;
  if (availability !== null) offer.availability = availability;
  if (shipping !== null) offer.shippingDetails = shipping;
  return '<html><head><script type="application/ld+json">' +
    JSON.stringify({ "@context": "https://schema.org", "@type": "Product", name: "Example", offers: offer }) +
    '<\/script></head><body><script src="https://cdn.shopify.com/shopify.js"><\/script><h1>Example</h1>' + extra + '</body></html>';
}

async function run(overrides = {}, options = {}) {
  const routes = {
    "/": () => html('<html><body><a href="/products/example">Example</a></body></html>'),
    "/products/example": () => html(product()),
    "/cart.js": () => json({ token: "private-cart-token", item_count: 0, items: [] }),
    ...overrides,
  };
  const calls = [];
  const result = await runAgentFriction(options.input || { domain: "shop.example.com" }, {
    lookup: options.lookup || lookup,
    perFetchMs: options.perFetchMs || 100,
    overallMs: options.overallMs || 1000,
    fetch: async (url, init) => {
      const u = new URL(url);
      calls.push({ url: String(url), method: init.method, headers: init.headers, redirect: init.redirect });
      assert.equal(init.method, "GET");
      assert.equal(init.redirect, "manual");
      const route = routes[u.pathname + u.search];
      if (typeof route === "function") return route(url, init);
      if (route !== undefined) return route;
      return html("Not found", 404);
    },
  });
  return { result, calls, status: (k) => result.checks?.[k]?.status };
}

let count = 0;
let failures = 0;
async function test(name, fn) {
  try {
    await fn();
    count++;
  } catch (e) {
    failures++;
    console.error("FAIL:", name, "-", String(e?.message || e).split("\n")[0]);
  }
}
const never = () => new Promise(() => {});

await test("all five checks pass and each has one fix line", async () => {
  const r = await run();
  assert.deepEqual(Object.keys(r.result.checks), ["price", "availability", "shipping", "cart", "botwall"]);
  for (const c of Object.values(r.result.checks)) {
    assert.equal(c.status, "pass");
    assert.equal(typeof c.fix, "string");
    assert.ok(c.fix.length > 0 && !c.fix.includes("\n"));
  }
  assert.ok(r.calls.every((c) => c.headers["User-Agent"] === AGENT_FRICTION_UA));
  assert.ok(!JSON.stringify(r.result).includes("private-cart-token"));
});

await test("price pass, fail, unknown", async () => {
  const only = (body) => ({ "/products/example": () => html(body) });
  for (const body of [
    product(),
    product({ price: null, extra: '<p class="price">€12.50</p>' }),
    product({ price: null, extra: '<meta itemprop="price" content="9.99">' }),
    product({ price: 0 }),
  ]) assert.equal((await run(only(body))).status("price"), "pass");
  assert.equal((await run(only(product({ price: null, extra: '<script>const price = "$25.00";<\/script>' })))).status("price"), "fail");
  assert.equal((await run({ "/products/example": () => { throw new Error("offline"); } })).status("price"), "unknown");
});

await test("availability pass, fail, unknown", async () => {
  assert.equal((await run()).status("availability"), "pass");
  assert.equal((await run({ "/products/example": () => html(product({ availability: "https://schema.org/OutOfStock" })) })).status("availability"), "pass");
  assert.equal((await run({ "/products/example": () => html(product({ availability: null, extra: "<p>In stock</p>" })) })).status("availability"), "pass");
  assert.equal((await run({ "/products/example": () => html(product({ availability: null, extra: '<script>var stock="In stock";<\/script>' })) })).status("availability"), "fail");
  assert.equal((await run({ "/products/example": () => html("error", 500) })).status("availability"), "unknown");
});

const noShipping = (extra = "") => product({ shipping: null, extra });
await test("shipping pass, fail, unknown", async () => {
  assert.equal((await run()).status("shipping"), "pass");
  assert.equal((await run({ "/products/example": () => html(noShipping("<p>Free U.S. shipping over $35</p>")) })).status("shipping"), "pass");
  const linked = { "/products/example": () => html(noShipping('<a href="/policies/shipping-policy">Shipping policy</a>')) };
  assert.equal((await run({ ...linked, "/policies/shipping-policy": () => html("<main><h1>Shipping</h1><p>Standard shipping takes three to five business days.</p></main>") })).status("shipping"), "pass");
  assert.equal((await run({ "/products/example": () => html(noShipping()) })).status("shipping"), "fail");
  assert.equal((await run(linked)).status("shipping"), "fail");
  assert.equal((await run({ ...linked, "/policies/shipping-policy": () => html("error", 503) })).status("shipping"), "unknown");
});

await test("cart pass, fail, unknown", async () => {
  assert.equal((await run()).status("cart"), "pass");
  assert.equal((await run({ "/cart.js": () => json({ error: "unauthorized" }, 401) })).status("cart"), "fail");
  const login = await run({ "/cart.js": () => redirect("/account/login") });
  assert.equal(login.status("cart"), "fail");
  assert.ok(!login.calls.some((c) => c.url.includes("/account/login")));
  assert.equal((await run({ "/cart.js": () => html("error", 500) })).status("cart"), "unknown");
  assert.equal((await run({ "/cart.js": () => html("<html>Welcome</html>") })).status("cart"), "unknown");
});

await test("WooCommerce cart and fallback discovery are GET-only", async () => {
  const woo = product().replace("https://cdn.shopify.com/shopify.js", "/wp-content/plugins/woocommerce/cart.js");
  const routes = {
    "/": () => html('<html><link rel="stylesheet" href="/wp-content/plugins/woocommerce/style.css"><a href="/?add-to-cart=12">Add</a></html>'),
    "/wp-json/wc/store/v1/products?per_page=5": () => json([{ permalink: BASE + "/item/example" }]),
    "/item/example": () => html(woo),
    "/wp-json/wc/store/v1/cart": () => json({ items: [], totals: { total_price: "0" } }),
  };
  const r = await run(routes);
  assert.equal(r.status("price"), "pass");
  assert.equal(r.status("cart"), "pass");
  const fallback = await run({
    ...routes,
    "/wp-json/wc/store/v1/cart": () => json({}, 404),
    "/?wc-ajax=get_refreshed_fragments": () => json({ fragments: { ".widget_shopping_cart_content": "" } }),
  });
  assert.equal(fallback.status("cart"), "pass");
  for (const c of [...r.calls, ...fallback.calls]) {
    assert.equal(c.method, "GET");
    assert.ok(!/add-to-cart|cart\/add|checkout/i.test(c.url), c.url);
  }
});

await test("mutating URLs are never fetched, including redirects", async () => {
  for (const target of [
    "/checkout", "/cart/add.js", "/?add-to-cart=1", "/cart/change?line=1",
    "/cart/%61dd", "/wp-json/wc/store/v1/cart/add-item", "/orders/1",
    "/?wc-ajax=add_to_cart",
  ]) {
    const initial = await run({}, { input: { domain: "shop.example.com", url: BASE + target } });
    assert.equal(initial.result.status, 400, target);
    assert.equal(initial.calls.length, 0);
    const r = await run({ "/cart.js": () => redirect(target) });
    assert.equal(r.status("cart"), "unknown", target);
    assert.equal(r.calls.length, 3, target);
  }
});

await test("bot wall: 403, challenges, healthy page, unknown", async () => {
  const blocked = await run({ "/": () => html("Forbidden", 403) });
  assert.equal(blocked.status("botwall"), "fail");
  for (const k of ["price", "availability", "shipping", "cart"]) assert.equal(blocked.status(k), "unknown");
  assert.equal(blocked.calls.length, 1);
  for (const response of [
    () => html("<html><title>Just a moment...</title><body>Checking your browser</body></html>", 200),
    () => html("<html><body>Please verify you are human</body></html>", 200),
    () => html("<html>blocked</html>", 503, { "cf-mitigated": "challenge" }),
  ]) assert.equal((await run({ "/": response })).status("botwall"), "fail");
  assert.equal((await run({ "/cart.js": () => html("Forbidden", 403) })).status("botwall"), "fail");
  assert.equal((await run({ "/products/example": () => html(product({ extra: '<script src="https://www.google.com/recaptcha/api.js"><\/script>' })) })).status("botwall"), "pass");
  for (const status of [404, 429, 500, 503]) {
    const r = await run({ "/": () => html("Unavailable", status) });
    assert.ok(Object.values(r.result.checks).every((c) => c.status === "unknown"), String(status));
  }
});

await test("failed and interrupted fetches return unknown", async () => {
  for (const route of [
    () => { throw new Error("offline"); },
    never,
    () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode("<p>partial")); c.error(new Error("broken")); } }), { headers: { "content-type": "text/html" } }),
  ]) {
    const r = await run({ "/": route });
    assert.ok(Object.values(r.result.checks).every((c) => c.status === "unknown"));
  }
  const start = Date.now();
  const dnsHang = await run({}, { lookup: never, overallMs: 40, perFetchMs: 100 });
  assert.ok(Date.now() - start < 500);
  assert.ok(Object.values(dnsHang.result.checks).every((c) => c.status === "unknown"));
});

await test("SSRF protection on initial and redirected requests", async () => {
  for (const address of ["127.0.0.1", "10.0.0.1", "169.254.169.254", "::1", "fd00::1"]) {
    const r = await run({}, { lookup: async () => [{ address, family: address.includes(":") ? 6 : 4 }] });
    assert.equal(r.calls.length, 0);
    assert.equal(r.result.status, 400);
  }
  let n = 0;
  const rebound = await run({}, { lookup: async () => [{ address: ++n === 1 ? "93.184.216.34" : "127.0.0.1", family: 4 }] });
  assert.equal(rebound.calls.length, 1);
  for (const target of ["http://127.0.0.1/", "http://169.254.169.254/latest/meta-data/", "https://other.example.com/", "file:///etc/passwd"]) {
    const r = await run({ "/": () => redirect(target) });
    assert.equal(r.calls.length, 1, target);
    assert.ok(Object.values(r.result.checks).every((c) => c.status === "unknown"));
  }
  for (const domain of ["127.0.0.1", "localhost", "https://user:pass@shop.example.com", "https://shop.example.com:8080", "ftp://shop.example.com", "test.internal"]) {
    const r = await run({}, { input: { domain } });
    assert.equal(r.result.status, 400, domain);
    assert.equal(r.calls.length, 0);
  }
});

function response() {
  return {
    headers: {}, code: 200, body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

await test("endpoint rejects writes, rate limits per IP, and disables caching", async () => {
  _resetAgentFrictionRateLimit();
  const call = async (method, ip) => {
    const res = response();
    await handler({ method, url: "/api/agent-friction?domain=localhost", headers: { "x-forwarded-for": ip } }, res);
    return res;
  };
  for (const m of ["POST", "PUT", "PATCH", "DELETE"]) assert.equal((await call(m, "192.0.2.1")).code, 405);
  for (let i = 0; i < 10; i++) {
    const r = await call("GET", "192.0.2.1");
    assert.equal(r.code, 400);
    assert.match(r.headers["cache-control"], /no-store/);
  }
  assert.equal((await call("GET", "192.0.2.1")).code, 429);
  assert.equal((await call("GET", "192.0.2.2")).code, 400);
  _resetAgentFrictionRateLimit();
});

await test("page script is valid and CI runs these tests", async () => {
  const page = readFileSync(new URL("../free/ai-agent-store-checker/index.html", import.meta.url), "utf8");
  for (const m of page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!m[1].includes("src") && !m[1].includes("application/ld+json")) new vm.Script(m[2]);
  }
  assert.ok(page.includes("/api/agent-friction?"),'page calls agent friction endpoint');
  assert.match(page, /https:\/\/sipiteno\.com\/shopify-agent-ready/);
  const ci = readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8");
  assert.match(ci, /run: node tests-x402\/test-agent-friction\.mjs/);
});

async function renderAgentFriction(data) {
  const source = readFileSync(new URL("../free/ai-agent-store-checker/index.html", import.meta.url), "utf8");
  const start = source.indexOf("// Agent friction block:");
  const end = source.indexOf("<\/script>", start);
  assert.ok(start >= 0 && end > start);
  const element = (tag) => ({
    tagName: tag.toUpperCase(), children: [], dataset: {}, style: {}, className: "", textContent: "",
    appendChild(c) { this.children.push(c); return c; },
    setAttribute() {},
    remove() {},
  });
  // The page declares its container before the marked block.
  const root = element("div");
  const context = {
    document: { getElementById: () => root, createElement: element, createTextNode: (text) => ({ ...element("#text"), textContent: text }) },
    afOut: root, afToken: 0, afCtl: null, afTimer: null,
    afLabels: { price: "Price", availability: "Availability", shipping: "Shipping", cart: "Cart path", botwall: "Bot wall" },
    AbortController, URL, URLSearchParams,
    setTimeout: () => 0, clearTimeout() {},
    fetch: async () => ({ ok: true, status: 200, json: async () => data }),
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end), context);
  await context.runAgentFriction("shop.example.com", "shop.example.com");
  const all = [];
  const walk = (n) => { all.push(n); for (const c of n.children || []) walk(c); };
  walk(root);
  return {
    ctas: all.filter((n) => n.tagName === "A" && n.className === "cta"),
    headings: all.filter((n) => /^H[1-6]$/.test(n.tagName || "")),
    all,
  };
}

const shopifyHomeNoShipping = () => html('<html><body><script src="https://cdn.shopify.com/s/x.js"><\/script><a href="/products/example">Example</a></body></html>');
const productFailures = [
  ["500", () => html("error", 500)],
  ["timeout", never],
  ["404", () => html("not found", 404)],
  ["redirect to /cart/add", () => redirect("/cart/add")],
  ["DNS rebind after homepage", () => html(product())],
];
for (const [name, response] of productFailures) {
  await test("P1 shipping is unknown and has no CTA when product fetch fails: " + name, async () => {
    let lookups = 0;
    const options = name.startsWith("DNS")
      ? { lookup: async () => [{ address: ++lookups === 1 ? "93.184.216.34" : "127.0.0.1", family: 4 }] }
      : {};
    const r = await run({ "/": shopifyHomeNoShipping, "/products/example": response }, options);
    assert.equal(r.status("shipping"), "unknown");
    assert.equal(r.status("price"), "unknown");
    assert.equal(r.status("availability"), "unknown");
    assert.ok(!r.calls.some((c) => c.url.includes("/cart/add")));
    if (name.startsWith("DNS")) assert.ok(!r.calls.some((c) => c.url.endsWith("/products/example")));
    const ui = await renderAgentFriction(r.result);
    assert.equal(ui.ctas.length, 0);
  });
}

await test("homepage shipping information still passes when product fetch fails", async () => {
  const r = await run({
    "/": () => html('<html><body><p>Free shipping on all orders</p><a href="/products/example">Example</a></body></html>'),
    "/products/example": () => html("error", 500),
  });
  assert.equal(r.status("shipping"), "pass");
});

await test("P2-3 audit CTA appears only for a failing Shopify store", async () => {
  const failing = product({ price: null });
  const shopify = await run({ "/products/example": () => html(failing) });
  assert.equal(shopify.result.platform, "shopify");
  const shopifyUi = await renderAgentFriction(shopify.result);
  assert.equal(shopifyUi.ctas.length, 1);
  assert.equal(shopifyUi.ctas[0].href, "https://sipiteno.com/shopify-agent-ready");

  const nonShopify = failing.replace("https://cdn.shopify.com/shopify.js", "/assets/app.js");
  const woo = await run({
    "/products/example": () => html(nonShopify + '<link href="/wp-content/plugins/woocommerce/x.css">'),
    "/wp-json/wc/store/v1/cart": () => json({ items: [], totals: {} }),
  });
  const other = await run({ "/products/example": () => html(nonShopify) });
  assert.equal(woo.result.platform, "woocommerce");
  assert.equal(other.result.platform, "other");
  for (const r of [woo, other]) {
    assert.equal(r.status("price"), "fail");
    assert.equal((await renderAgentFriction(r.result)).ctas.length, 0);
  }
  assert.equal((await renderAgentFriction((await run()).result)).ctas.length, 0);
});

await test("P2-4 price only in related products is not a pass", async () => {
  for (const body of [
    '<html><body><h1>E</h1><div class="related"><span class="price">$19.00</span></div><p>Sold out</p></body></html>',
    '<html><body><h1>E</h1><section class="related-products"><section><div><span class="price">$19.00</span></div></section></section></body></html>',
  ]) {
    assert.equal((await run({ "/products/example": () => html(body) })).status("price"), "fail");
  }
  assert.equal((await run({ "/products/example": () => html('<div class="related"><div><span class="price">$19</span></div><div>More</div></div><p class="price">$25.00</p><p>In stock</p>') })).status("price"), "pass");
});

await test("P2-4 price only in a JSON-LD ItemList is not a pass", async () => {
  const lists = [
    { "@type": "ItemList", itemListElement: [{ "@type": "Product", offers: { price: "9.99" } }] },
    { "@context": "https://schema.org", "@graph": [{ "@type": "ItemList", itemListElement: [{ "@type": "ListItem", item: { "@type": "Product", offers: { price: "9.99", availability: "InStock" } } }] }] },
  ];
  for (const list of lists) {
    const body = '<html><head><script type="application/ld+json">' + JSON.stringify(list) + '<\/script></head><body><h1>E</h1></body></html>';
    const r = await run({ "/products/example": () => html(body) });
    assert.equal(r.status("price"), "fail");
    assert.equal(r.status("availability"), "fail");
  }
  const grouped = '<script type="application/ld+json">' + JSON.stringify({ "@graph": [{ "@type": "ProductGroup", name: "Main", hasVariant: [{ "@type": "Product", offers: { price: "20", availability: "InStock" } }] }] }) + '<\/script><h1>Main</h1>';
  const main = await run({ "/products/example": () => html(grouped) });
  assert.equal(main.status("price"), "pass");
  assert.equal(main.status("availability"), "pass");
});

await test("P2-4 availability only in a review is not a pass", async () => {
  const bodies = [
    '<html><body><h1>E</h1><span class=price>$25</span><div class=reviews>Review: item arrived, was in stock quickly</div></body></html>',
    '<html><body><h1>E</h1><span class="price">$25</span><div id="reviews"><div>Great</div><div>Found it in stock</div></div><script type="application/ld+json">{"@type":"Product","name":"E","offers":{"price":"25"},"review":{"@type":"Product","availability":"InStock"}}<\/script></body></html>',
  ];
  for (const body of bodies) {
    const r = await run({ "/products/example": () => html(body) });
    assert.equal(r.status("price"), "pass");
    assert.equal(r.status("availability"), "fail");
  }
});

await test("P2-5 Italian shipping policy is found", async () => {
  const r = await run({
    "/products/example": () => html(product({ shipping: null, extra: '<a href="/pages/spedizioni">Spedizioni</a>' })),
    "/pages/spedizioni": () => html("<html><body><h1>Spedizioni</h1><p>Spedizione gratuita sopra 50 euro. Consegna in 3 giorni.</p></body></html>"),
  });
  assert.equal(r.status("shipping"), "pass");
  assert.ok(r.calls.some((c) => c.url === BASE + "/pages/spedizioni"));
  const labelOnly = await run({
    "/products/example": () => html(product({ shipping: null, extra: '<a href="/pages/info">Spedizioni</a>' })),
    "/pages/info": () => html("<html><body><h1>Spedizioni</h1><p>Spedizione gratuita sopra 50 euro. Consegna in 3 giorni.</p></body></html>"),
  });
  assert.equal(labelOnly.status("shipping"), "pass");
});

await test("P2-5 parked page returns unknown", async () => {
  const parked = "<html><head><title>shop.example.com</title></head><body><h1>This domain is for sale</h1><a href='/products/x'>x</a></body></html>";
  const home = await run({ "/": () => html(parked), "/products/x": () => html("<html><body>Welcome</body></html>") });
  assert.ok(Object.values(home.result.checks).every((c) => c.status === "unknown"));
  assert.equal(home.calls.length, 1);
  const p = await run({ "/": shopifyHomeNoShipping, "/products/example": () => html(parked) });
  for (const k of ["price", "availability", "shipping"]) assert.equal(p.status(k), "unknown");
});

await test("P2-6 Agent friction title is a second-level heading", async () => {
  const ui = await renderAgentFriction((await run()).result);
  assert.equal(ui.headings.length, 1);
  assert.equal(ui.headings[0].tagName, "H2");
  assert.equal(ui.headings[0].className, "verdict-big");
  assert.equal(ui.headings[0].textContent, "Agent friction");
});

const r3ld = (o) => '<script type="application/ld+json">' + JSON.stringify(o) + '<\/script>';
const r3Shopify = '<script src="https://cdn.shopify.com/s/x.js"><\/script>';
const r3Woo = '<link rel="stylesheet" href="/wp-content/plugins/woocommerce/style.css">';
const r3ItemList = r3ld({
  "@context": "https://schema.org",
  "@type": "ItemList",
  itemListElement: [{ "@type": "ListItem", position: 1, item: { "@type": "Product", name: "Example", offers: { price: "25.00", availability: "https://schema.org/InStock" } } }],
});
const r3Home = (extra = r3Shopify + r3ItemList, links = '<a href="/products/example">Example</a>') =>
  () => html('<html><head>' + extra + '</head><body><h1>Shop</h1>' + links + '</body></html>');
const r3Raw = (body, status = 200) => () => new Response(body, { status, headers: { "content-type": "application/json" } });
const r3BigCatalog = () => new Response('{"products":[' + ' '.repeat(2 * 1024 * 1024) + ']}', { headers: { "content-type": "application/json" } });

for (const [name, response] of [["500", () => html("error", 500)], ["timeout", never]]) {
  await test("P1-2 ItemList homepage: product " + name + " gives unknown price and availability and no CTA", async () => {
    const r = await run({ "/": r3Home(), "/products/example": response });
    assert.equal(r.result.platform, "shopify");
    assert.ok(r.calls.some((c) => c.url === BASE + "/products/example"));
    for (const k of ["price", "availability", "shipping"]) assert.equal(r.status(k), "unknown", k);
    assert.equal((await renderAgentFriction(r.result)).ctas.length, 0);

    const main = r3ld({ "@type": "Product", name: "Main" });
    const withMain = await run({ "/": r3Home(r3Shopify + main), "/products/example": response });
    assert.equal(withMain.status("price"), "unknown");
    assert.equal(withMain.status("availability"), "unknown");
    assert.equal((await renderAgentFriction(withMain.result)).ctas.length, 0);
  });
}

await test("ItemList-only homepage without a product page gives unknown", async () => {
  const r = await run({ "/": r3Home(r3ItemList, "") });
  assert.equal(r.status("price"), "unknown");
  assert.equal(r.status("availability"), "unknown");
  const readableProduct = await run({
    "/": r3Home(),
    "/products/example": () => html(product({ price: null, availability: null })),
  });
  assert.equal(readableProduct.status("price"), "fail");
  assert.equal(readableProduct.status("availability"), "fail");
  assert.equal((await renderAgentFriction(readableProduct.result)).ctas.length, 1);
});

for (const [name, response] of [
  ["invalid JSON", r3Raw("not json")],
  ["truncated body", r3BigCatalog],
  ["unexpected object", () => json({ error: "unavailable" })],
  ["204", () => new Response(null, { status: 204 })],
  ["unusable entries", () => json({ products: [{ name: "Example" }] })],
]) {
  await test("unreadable Shopify catalog discovery gives unknown: " + name, async () => {
    const main = r3ld({ "@type": "Product", name: "Main" });
    const r = await run({ "/": r3Home(r3Shopify + main, ""), "/products.json?limit=5": response });
    for (const k of ["price", "availability", "shipping"]) assert.equal(r.status(k), "unknown", k);
    assert.equal((await renderAgentFriction(r.result)).ctas.length, 0);
    const shipping = await run({
      "/": r3Home(r3Shopify, "<p>Free shipping on all orders</p>"),
      "/products.json?limit=5": response,
    });
    assert.equal(shipping.status("shipping"), "pass");
  });
}

await test("unreadable WooCommerce catalog discovery gives unknown shipping", async () => {
  for (const response of [r3Raw("bad json"), () => json({ code: "error" })]) {
    const r = await run({
      "/": r3Home(r3Woo, ""),
      "/wp-json/wc/store/v1/products?per_page=5": response,
      "/wp-json/wc/store/v1/cart": () => json({ items: [], totals: {} }),
    });
    for (const k of ["price", "availability", "shipping"]) assert.equal(r.status(k), "unknown", k);
  }
});

await test("product or shipping page returning a login page is not a product failure", async () => {
  const login = () => html("<html><head><title>Sign in</title></head><body><p>Please use your account.</p></body></html>");
  const r = await run({ "/": r3Home(r3Shopify), "/products/example": login });
  for (const k of ["price", "availability", "shipping"]) assert.equal(r.status(k), "unknown", k);
  assert.equal((await renderAgentFriction(r.result)).ctas.length, 0);
  const shipping = await run({
    "/products/example": () => html(noShipping('<a href="/policies/shipping-policy">Shipping</a>')),
    "/policies/shipping-policy": login,
  });
  assert.equal(shipping.status("shipping"), "unknown");
});

await test("partial HTTP responses do not turn missing data into failures", async () => {
  const r = await run({ "/products/example": () => html(product({ price: null, availability: null, shipping: null }), 206) });
  for (const k of ["price", "availability", "shipping"]) assert.equal(r.status(k), "unknown", k);
});

await test("cart server errors with a login title give unknown", async () => {
  for (const status of [408, 429, 500, 502, 503]) {
    const error = () => html("<html><head><title>Login service unavailable</title></head><body>Try again later</body></html>", status);
    const shopify = await run({ "/cart.js": error });
    assert.equal(shopify.status("cart"), "unknown", "shopify " + status);
    const woo = await run({
      "/": r3Home(r3Woo),
      "/products/example": () => html(product().replace("https://cdn.shopify.com/shopify.js", "/wp-content/plugins/woocommerce/x.js")),
      "/wp-json/wc/store/v1/cart": error,
    });
    assert.equal(woo.status("cart"), "unknown", "woo " + status);
    const other = await run({
      "/": r3Home("", '<a href="/products/example">Example</a><a href="/cart">Cart</a>'),
      "/products/example": () => html(product().replace("https://cdn.shopify.com/shopify.js", "/assets/app.js")),
      "/cart": error,
    });
    assert.equal(other.status("cart"), "unknown", "other " + status);
  }
});

await test("unreadable WooCommerce cart followed by missing fallback gives unknown", async () => {
  const wooProduct = product().replace("https://cdn.shopify.com/shopify.js", "/wp-content/plugins/woocommerce/x.js");
  const base = { "/": r3Home(r3Woo), "/products/example": () => html(wooProduct) };
  for (const first of [r3Raw("bad json"), () => json({ unexpected: true }), r3Raw("", 400)]) {
    const r = await run({ ...base, "/wp-json/wc/store/v1/cart": first, "/?wc-ajax=get_refreshed_fragments": () => html("missing", 404) });
    assert.equal(r.status("cart"), "unknown");
    const fallback = await run({ ...base, "/wp-json/wc/store/v1/cart": first, "/?wc-ajax=get_refreshed_fragments": () => json({ fragments: {} }) });
    assert.equal(fallback.status("cart"), "pass");
  }
  const missing = await run({
    ...base,
    "/wp-json/wc/store/v1/cart": () => html("missing", 404),
    "/?wc-ajax=get_refreshed_fragments": () => html("missing", 404),
  });
  assert.equal(missing.status("cart"), "fail");
});

await test("cart is unknown when an unread product could identify the store platform", async () => {
  for (const response of [() => html("error", 500), never]) {
    const routes = {
      "/": r3Home("", '<a href="/products/example">Example</a><a href="/cart">Cart</a><p>Free shipping on all orders</p>'),
      "/products/example": response,
      "/cart": () => html("missing", 404),
    };
    assert.equal((await run(routes)).status("cart"), "unknown");
    const goodCart = await run({ ...routes, "/cart": () => html("<html><body>Your cart is empty</body></html>") });
    assert.equal(goodCart.status("cart"), "pass");
  }
  const independent = await run({
    "/": r3Home(r3Shopify),
    "/products/example": () => html("error", 500),
    "/cart.js": () => redirect("/account/login"),
  });
  assert.equal(independent.status("cart"), "fail");
});

await test("server error pages do not cause a bot-wall failure", async () => {
  for (const status of [408, 500, 502, 504]) {
    const error = () => html('<html><head><title>Access denied</title></head><body><div id="captcha-form"></div>Internal error</body></html>', status);
    for (const route of ["/", "/products/example", "/cart.js"]) {
      const r = await run({ [route]: error });
      assert.equal(r.status("botwall"), "unknown", route + " " + status);
    }
  }
  const challenge = await run({ "/cart.js": () => html("blocked", 500, { "cf-mitigated": "challenge" }) });
  assert.equal(challenge.status("botwall"), "fail");
});

const r3Languages = [
  { lang: "es-ES", label: "Envíos", path: "/pages/envíos", content: "Envíos gratuitos para pedidos superiores a 50 euros.", parked: "Este dominio está en venta" },
  { lang: "nl", label: "Verzending", path: "/pages/verzending", content: "Verzending is gratis bij bestellingen boven 50 euro.", parked: "Deze domeinnaam staat te koop" },
  { lang: "de", label: "Lieferung", path: "/pages/lieferung", content: "Die Lieferung dauert drei bis fünf Werktage.", parked: "Diese Domain steht zum Verkauf" },
  { lang: "it", label: "Consegna", path: "/pages/consegna", content: "Consegna gratuita per ordini superiori a 50 euro.", parked: "Questo dominio è in vendita" },
];
await test("Spanish, Dutch, German and Italian shipping policies are recognized", async () => {
  for (const l of r3Languages) {
    for (const [label, path] of [[l.label, "/pages/info"], ["Info", l.path]]) {
      const key = encodeURI(path);
      const r = await run({
        "/products/example": () => html(noShipping('<a href="' + path + '">' + label + '</a>')),
        [key]: () => html("<html><body><main>" + l.content + "</main></body></html>"),
      });
      assert.equal(r.status("shipping"), "pass", l.lang + " " + path);
    }
    const unclear = await run({
      "/products/example": () => html(noShipping("<p>...</p>").replace("<html>", '<html lang="' + l.lang + '">')),
    });
    assert.equal(unclear.status("shipping"), "unknown", l.lang);
  }
});

await test("Spanish, Dutch, German and Italian parked pages give unknown", async () => {
  for (const l of r3Languages) {
    const parked = () => html("<html><head><title>shop.example.com</title></head><body><h1>" + l.parked + "</h1></body></html>");
    const home = await run({ "/": parked });
    assert.ok(Object.values(home.result.checks).every((c) => c.status === "unknown"), l.lang);
    const p = await run({ "/": r3Home(r3Shopify), "/products/example": parked });
    for (const k of ["price", "availability", "shipping"]) assert.equal(p.status(k), "unknown", l.lang);
  }
});

assert.equal(networkCalls, 0);
console.log("Agent friction: " + count + " tests passed");
if (failures) {
  console.error("Agent friction: " + failures + " tests failed");
  process.exitCode = 1;
}
