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
async function test(name, fn) {
  try {
    await fn();
    count++;
  } catch (e) {
    console.error("FAIL:", name);
    throw e;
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

assert.equal(networkCalls, 0);
console.log("Agent friction: " + count + " tests passed");
