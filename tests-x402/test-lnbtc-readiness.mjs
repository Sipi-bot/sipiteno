// Tests for x402-lnbtc-readiness (offline, mocked fetch only).
import { strict as assert } from "node:assert";
import { lnbtcReadinessTool } from "../api/_lib/x402tools/x402-lnbtc-readiness.mjs";

const tests = [];
const t = (name, fn) => tests.push([name, fn]);

// --- mock fetch plumbing -----------------------------------------------------
const URLS = {
  ready: "https://lnready.example/api/weather",
  partial: "https://lnpartial.example/api/weather",
  absent: "https://lnabsent.example/api/weather",
  headerOnly: "https://lnheader.example/api/tool",
  dead: "https://lndead.example/api/tool",
};

const READY_CHALLENGE = {
  x402Version: 2,
  error: "payment required: pay over Lightning, verify with the preimage returned by the node",
  accepts: [{ scheme: "lnbtc", network: "lightning", maxAmountRequired: "2000", payTo: "lnbc1..." }],
  extensions: { lightning: { rails: "lnbtc", cltv: 18 } },
};

function makeRes({ status = 200, body = "", headers = {} } = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
    headers: { get: (n) => headers[n.toLowerCase()] ?? null },
  };
}

// mockFetch: routes by URL, case-specific overrides first, origin defaults after.
function makeMockFetch(caseKind) {
  const origin = new URL(URLS[caseKind]).origin;
  if (caseKind === "dead") return async () => { throw new Error("ECONNREFUSED (origin dead)"); };
  const manifestBody = caseKind === "partial" || caseKind === "ready"
    ? JSON.stringify({ resources: [{ description: "weather data paid via Lightning L402" }] })
    : JSON.stringify({ resources: [{ description: "weather data" }] });
  const table = {
    [origin + "/.well-known/x402"]: makeRes({ body: manifestBody }),
    [origin + "/.well-known/ai-plugin.json"]: makeRes({ body: caseKind === "ready" ? JSON.stringify({ description_for_model: "accepts lnbtc lightning payments" }) : JSON.stringify({ description_for_model: "weather api" }) }),
    [origin + "/llms.txt"]: makeRes({ status: 404, body: "" }),
  };
  if (caseKind === "ready") table[URLS.ready] = makeRes({ status: 402, body: JSON.stringify(READY_CHALLENGE) });
  else if (caseKind === "partial") table[URLS.partial] = makeRes({ status: 402, body: JSON.stringify({ accepts: [{ scheme: "exact", network: "eip155:8453" }] }) });
  else if (caseKind === "headerOnly") table[URLS.headerOnly] = makeRes({ status: 402, body: "Payment Required", headers: { "payment-required": Buffer.from(JSON.stringify(READY_CHALLENGE)).toString("base64") } });
  else if (caseKind === "absent") table[URLS.absent] = makeRes({ status: 402, body: JSON.stringify({ accepts: [{ scheme: "exact", network: "eip155:8453" }] }) });
  return async (url) => {
    if (!(url in table) || table[url] === null) throw new Error("ECONNREFUSED " + url);
    return table[url];
  };
}

async function scan(kind, url) {
  return lnbtcReadinessTool.run({ url }, { fetch: makeMockFetch(kind) });
}

// --- ready -------------------------------------------------------------------
t("ready case: full lightning challenge -> ready", async () => {
  const r = await scan("ready", URLS.ready);
  assert.equal(r.ok, true);
  const res = r.result;
  assert.equal(res.verdict, "ready");
  assert.equal(res.ready, true);
  assert.equal(res.url, URLS.ready);
  assert.ok(typeof res.checked_at === "string" && !Number.isNaN(Date.parse(res.checked_at)));
  const ids = res.checks.map((c) => c.id);
  assert.deepEqual(ids.sort(), ["accepts_scheme", "docs_lightning", "extensions_lightning", "howto_lightning", "manifest_lightning"]);
  assert.ok(res.checks.every((c) => c.ok === true), JSON.stringify(res.checks));
  assert.ok(res.checks.find((c) => c.id === "accepts_scheme").detail.includes("lnbtc"));
  assert.equal(res.steps.length, 1);
  assert.ok(res.steps[0].includes("no steps needed"));
});
t("ready case: base64 PAYMENT-REQUIRED header challenge works too", async () => {
  const r = await scan("headerOnly", URLS.headerOnly);
  assert.equal(r.ok, true);
  assert.equal(r.result.verdict, "ready");
});

// --- partial -----------------------------------------------------------------
t("partial case: lightning mentioned, no lnbtc accept -> partial + steps", async () => {
  const r = await scan("partial", URLS.partial);
  assert.equal(r.ok, true);
  const res = r.result;
  assert.equal(res.verdict, "partial");
  assert.equal(res.ready, false);
  const scheme = res.checks.find((c) => c.id === "accepts_scheme");
  assert.equal(scheme.ok, false);
  assert.ok(scheme.detail.includes("exact"));
  const manifest = res.checks.find((c) => c.id === "manifest_lightning");
  assert.equal(manifest.ok, true);
  assert.ok(res.steps.length >= 1 && res.steps.length <= 3);
  assert.ok(res.steps.some((s) => s.includes("lnbtc")));
});

// --- absent ------------------------------------------------------------------
t("absent case: plain x402 challenge, no lightning anywhere -> absent", async () => {
  const r = await scan("absent", URLS.absent);
  assert.equal(r.ok, true);
  const res = r.result;
  assert.equal(res.verdict, "absent");
  assert.equal(res.ready, false);
  assert.ok(res.checks.every((c) => c.ok === false));
  assert.ok(res.steps.length >= 1 && res.steps.length <= 3);
  assert.ok(res.steps.some((s) => s.includes("AgentPay402")));
});

// --- unreachable: settle only on real answer ----------------------------------
t("dead endpoint: ok:false, no payment note, no result", async () => {
  const r = await scan("dead", URLS.dead);
  assert.equal(r.ok, false);
  assert.equal(r.status, 502);
  assert.equal(r.error, "target_unreachable");
  assert.match(r.note, /no payment was taken/);
});

// --- validate -----------------------------------------------------------------
t("validate: missing url", () => {
  assert.equal(lnbtcReadinessTool.validate({}).error, "url_required");
});
t("validate: bad url", () => {
  assert.equal(lnbtcReadinessTool.validate({ url: "not a url" }).error, "bad_url");
  assert.equal(lnbtcReadinessTool.validate({ url: "https://ftp://x" }).error, "bad_url");
});
t("validate: scheme-less url gets https prefix", () => {
  const v = lnbtcReadinessTool.validate({ url: "seller.com/api/x" });
  assert.equal(v.ok, true);
  assert.equal(v.value.url, "https://seller.com/api/x");
  assert.equal(v.value.origin, "https://seller.com");
});
t("validate: javascript: rejected", () => {
  assert.equal(lnbtcReadinessTool.validate({ url: "javascript:alert(1)" }).error, "bad_url");
});

// --- cache ---------------------------------------------------------------------
t("cache: 15 min TTL serves cached core without refetching", async () => {
  let calls = 0;
  const origin = new URL(URLS.ready).origin;
  const mk = () => async (url) => {
    calls += 1;
    if (url === URLS.ready) return makeRes({ status: 402, body: JSON.stringify(READY_CHALLENGE) });
    if (url === origin + "/.well-known/x402" || url === origin + "/.well-known/ai-plugin.json") return makeRes({ body: JSON.stringify({ description: "lightning lnbtc" }) });
    return makeRes({ status: 404, body: "" });
  };
  const f = mk();
  const r1 = await lnbtcReadinessTool.run({ url: URLS.ready }, { fetch: f });
  const n = calls;
  const r2 = await lnbtcReadinessTool.run({ url: URLS.ready }, { fetch: f });
  assert.equal(calls, n, "cached run must not refetch");
  assert.equal(r2.result.verdict, "ready");
  assert.ok(new Date(r2.result.checked_at).getTime() >= new Date(r1.result.checked_at).getTime());
});

// --- tool shape ------------------------------------------------------------------
t("tool shape: slug, price, method, contract", () => {
  const tool = lnbtcReadinessTool;
  assert.equal(tool.slug, "x402-lnbtc-readiness");
  assert.equal(tool.priceAtomic, 2000);
  assert.equal(tool.priceLabel, "0.002");
  assert.equal(tool.method, "GET");
  assert.equal(tool.path, "/api/x402/x402-lnbtc-readiness");
  assert.deepEqual(tool.required, ["url"]);
  assert.ok(tool.description.length <= 500, `len ${tool.description.length}`);
  assert.ok(tool.description.includes("x402-lnbtc-readiness"));
  assert.ok(/lightning|lnbtc|L402/i.test(tool.description));
  assert.ok(tool.run instanceof Function || typeof tool.run === "function");
});

let failed = 0;
let passed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    passed += 1;
  } catch (e) {
    failed += 1;
    console.error(`FAIL: ${name}\n  ${e.message}`);
  }
}

console.log(`lnbtc-readiness: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
