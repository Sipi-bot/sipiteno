// Preview param aliases: fx-rate base/source -> from, target/quote -> to.
// preview.mjs must resolve tool.paramAliases before dropping unknown query keys.
// Run: node tests-x402/test-fx-rate-preview-aliases.mjs
import { serveGenericPreview, applyParamAliases } from "../api/_lib/x402tools/preview.mjs";
import { fxRateTool } from "../api/_lib/x402tools/fx-rate.mjs";
import { vatCheckTool } from "../api/_lib/x402tools/vat-check.mjs";
import { urlResolveTool } from "../api/_lib/x402tools/x402-url-resolve.mjs";
import { ibanCheckTool } from "../api/_lib/x402tools/iban-check.mjs";
import { PAID, toolList } from "../api/mcp-x402.mjs";
import handler from "../api/x402/[tool].mjs";

let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: undefined,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[String(k).toLowerCase()] = v; },
  };
}

const ECB = "<Cube><Cube time='2026-12-11'><Cube currency='USD' rate='1.0827'/><Cube currency='GBP' rate='0.8300'/><Cube currency='JPY' rate='160.00'/></Cube></Cube>";
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  if (String(url).includes("ecb.europa.eu")) {
    return new Response(ECB, { status: 200, headers: { "content-type": "application/xml" } });
  }
  throw new Error("unexpected fetch " + url);
};

let ipSeq = 0;
async function preview(tool, query) {
  const res = mkRes();
  ipSeq += 1;
  await serveGenericPreview(tool, { headers: { "x-forwarded-for": "alias-test-" + ipSeq }, query }, res);
  return res;
}

function previewResult(res) {
  return res.body && res.body.result;
}

// --- applyParamAliases unit ---
{
  const mapped = applyParamAliases(
    { base: "USD", target: "EUR", amount: "100" },
    { base: "from", source: "from", target: "to", quote: "to" },
  );
  ok(mapped.from === "USD" && mapped.to === "EUR" && mapped.amount === "100", "aliases map onto canonical names");
  const wins = applyParamAliases(
    { from: "USD", base: "EUR", to: "GBP", target: "JPY" },
    { base: "from", target: "to" },
  );
  ok(wins.from === "USD" && wins.to === "GBP", "canonical from/to win over aliases");
  const untouched = applyParamAliases({ vat: "IE6388047V", base: "USD" }, undefined);
  ok(untouched.vat === "IE6388047V" && untouched.from === undefined, "no paramAliases leaves query unchanged");
}

ok(fxRateTool.paramAliases && fxRateTool.paramAliases.base === "from" && fxRateTool.paramAliases.source === "from" && fxRateTool.paramAliases.target === "to" && fxRateTool.paramAliases.quote === "to", "fx-rate declares paramAliases");
ok(!vatCheckTool.paramAliases && !urlResolveTool.paramAliases && !ibanCheckTool.paramAliases, "other tools do not declare paramAliases");

// --- fx-rate preview aliases ---
{
  const baseTarget = await preview(fxRateTool, { base: "USD", target: "EUR", amount: "100" });
  const r = previewResult(baseTarget);
  ok(baseTarget.code === 200 && baseTarget.body.ok === true && r && r.from === "USD" && r.to === "EUR" && r.amount === 100, "preview accepts base/target aliases");

  const sourceQuote = await preview(fxRateTool, { source: "GBP", quote: "JPY", amount: "10" });
  const sq = previewResult(sourceQuote);
  ok(sourceQuote.code === 200 && sq && sq.from === "GBP" && sq.to === "JPY", "preview accepts source/quote aliases");

  const mixedA = await preview(fxRateTool, { base: "USD", to: "EUR", amount: "50" });
  const ma = previewResult(mixedA);
  ok(mixedA.code === 200 && ma && ma.from === "USD" && ma.to === "EUR", "preview accepts mixed base + canonical to");

  const mixedB = await preview(fxRateTool, { from: "GBP", target: "USD", amount: "20" });
  const mb = previewResult(mixedB);
  ok(mixedB.code === 200 && mb && mb.from === "GBP" && mb.to === "USD", "preview accepts mixed canonical from + target");

  const mixedC = await preview(fxRateTool, { source: "USD", to: "GBP", amount: "5" });
  const mc = previewResult(mixedC);
  ok(mixedC.code === 200 && mc && mc.from === "USD" && mc.to === "GBP", "preview accepts mixed source + canonical to");

  const canon = await preview(fxRateTool, { from: "USD", base: "EUR", to: "GBP", target: "JPY", amount: "100" });
  const cw = previewResult(canon);
  ok(canon.code === 200 && cw && cw.from === "USD" && cw.to === "GBP", "preview canonical from/to win over aliases");

  const canonicalOnly = await preview(fxRateTool, { from: "USD", to: "EUR", amount: "100" });
  const co = previewResult(canonicalOnly);
  ok(canonicalOnly.code === 200 && co && co.from === "USD" && co.to === "EUR", "preview still accepts canonical from/to");

  const bad = await preview(fxRateTool, { base: "US", target: "EUR", amount: "100" });
  ok(bad.code === 400 && bad.body && bad.body.error === "invalid_currency", "preview aliases still fail closed on invalid currency codes");
}

// --- other tools unaffected ---
{
  const noAlias = {
    slug: "no-alias-stub",
    params: { from: { description: "from" }, to: { description: "to" } },
    exampleQuery: { from: "AAA", to: "BBB" },
    validate: (q) => (q.from && q.to ? { ok: true, value: q } : { ok: false, error: "missing_params" }),
    run: (v) => ({ ok: true, result: v }),
  };
  const dropped = await preview(noAlias, { base: "USD", target: "EUR", amount: "100" });
  const droppedResult = previewResult(dropped);
  ok(dropped.code === 200 && dropped.body && dropped.body.input_source === "example" && droppedResult && droppedResult.from === "AAA" && droppedResult.to === "BBB", "tool without paramAliases still ignores base/target and does not treat them as from/to");

  const vat = await preview(vatCheckTool, { vat: "ZZ1", base: "USD", target: "EUR" });
  ok(vat.code === 400 && vat.body && /invalid/.test(String(vat.body.error || "")), "vat-check preview still validates vat and ignores fx aliases");

  const url = await preview(urlResolveTool, { base: "https://example.com/blog/post", rel: "../img/logo.png" });
  const ur = previewResult(url);
  ok(url.code === 200 && ur && String(ur.resolved).includes("https://example.com/img/logo.png"), "url-resolve preview still treats base as its own param");

  const iban = await preview(ibanCheckTool, { iban: "!!", base: "USD", target: "EUR" });
  ok(iban.code === 400 && iban.body && iban.body.ok === false, "iban-check preview still fail-closes invalid iban with unused aliases present");
}

// --- HTTP handler path used by /api/x402/fx-rate-preview ---
{
  const res = mkRes();
  await handler(
    { method: "GET", headers: { "x-forwarded-for": "alias-handler-1" }, query: { tool: "fx-rate-preview", base: "USD", target: "EUR", amount: "100" } },
    res,
    { env: {}, fetch: async () => { throw new Error("handler preview uses global fetch"); } },
  );
  const r = res.body && res.body.result;
  ok(res.code === 200 && r && r.from === "USD" && r.to === "EUR" && r.amount === 100, "GET /api/x402/fx-rate-preview?base=USD&target=EUR&amount=100 succeeds");
}

ok(PAID.length === 673, `PAID registry stays 673 (got ${PAID.length})`);
ok(toolList().length === 674, `MCP tools stay 674 (got ${toolList().length})`);

globalThis.fetch = realFetch;
console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
