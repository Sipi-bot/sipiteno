// Unit tests for myDATA Precheck (scope: pm-cuts/mydata-precheck-2026-12-16.md). Run: node tests-x402/test-mydata-precheck.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mydataPrecheckTool as T, servePreview, precheck, afmValid, parseXml, DISCLAIMER, SAMPLE_INVOICE, MAX_LINES, xsDateValid } from "../api/_lib/x402tools/mydata-precheck.mjs";
import { AADE_COMBINATIONS, AADE_XSD, AADE_SOURCE } from "../api/_lib/x402tools/mydata-aade-data.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(here, "fixtures", "mydata-precheck");
let pass = 0, fail = 0;
async function t(name, fn) { try { await fn(); pass++; } catch (e) { fail++; console.error("FAIL", name, "-", e.message); } }

// tool contract (same shape checks as the other x402 tool smokes)
await t("contract", async () => {
  assert.equal(T.slug, "mydata-precheck"); assert.equal(T.path, "/api/x402/mydata-precheck"); assert.equal(T.method, "POST");
  assert.equal(T.priceAtomic, 10000); assert.equal(T.priceLabel, "0.01");
  assert.ok(T.description.length >= 80 && T.description.length <= 500, "description length " + T.description.length);
  assert.equal(T.validate(T.exampleQuery).ok, true);
  const out = await T.run(T.validate(T.exampleQuery).value);
  assert.equal(out.ok, true);
  for (const k of T.outputSchema.required) assert.ok(k in out.result, "required key " + k);
  assert.ok(!JSON.stringify(out).includes("NaN"));
});

// AADE data transcribed unchanged
await t("aade data", () => {
  assert.equal(Object.keys(AADE_COMBINATIONS).length, 53, "53 invoice-type sheets");
  assert.equal(AADE_SOURCE.version, "2.0.2");
  assert.deepEqual(AADE_COMBINATIONS["1.1"].income[0], { category: "category1_1", values: ["E3_561_001", "E3_561_002", "E3_561_007"] });
  assert.ok(AADE_XSD.enums.InvoiceType.includes("1.1") && AADE_XSD.enums.InvoiceType.length === 55);
});

await t("afm", () => {
  assert.equal(afmValid("090000045"), true); assert.equal(afmValid("100000003"), true);
  assert.equal(afmValid("100000004"), false); assert.equal(afmValid("000000000"), false); assert.equal(afmValid("12345678"), false);
});

// fixtures: one passing and one failing invoice per v1 rule
const files = fs.readdirSync(FIX).filter((f) => f.endsWith(".json")).sort();
assert.ok(files.length >= 16, "fixtures present");
const seenCodes = new Set();
for (const f of files) {
  await t("fixture " + f, async () => {
    const fx = JSON.parse(fs.readFileSync(path.join(FIX, f), "utf8"));
    const v = T.validate(fx.body);
    assert.equal(v.ok, true, "validate ok: " + (v.error || ""));
    const r = (await T.run(v.value)).result;
    const codes = [...new Set(r.errors.map((e) => e.aade_code))].sort();
    assert.equal(r.pass, fx.expect.pass, "pass flag; errors=" + JSON.stringify(r.errors.map((e) => e.aade_code + ":" + e.path)));
    assert.deepEqual(codes, [...fx.expect.codes].sort(), "codes");
    for (const w of fx.expect.warnings || []) assert.ok(r.warnings.some((x) => x.rule === w), "warning " + w);
    for (const e of r.errors) { assert.equal(e.aade_doc_version, "2.0.2"); assert.ok(e.path && e.message && e.source); seenCodes.add(e.aade_code); }
    assert.equal(r.disclaimer, DISCLAIMER);
    if (f.includes("xml")) assert.equal(r.input_format, "xml");
  });
}
await t("every cut rule has a failing fixture", () => { for (const c of [101, 202, 203, 207, 209, 217, 306, 307, 308, 313]) assert.ok(seenCodes.has(c), "code " + c); });

// detail checks
await t("307/313/308 allowed values", () => {
  const b = structuredClone(SAMPLE_INVOICE); b.invoiceDetails[0].incomeClassification[0].classificationType = "E3_561_003";
  const e = precheck(b).errors[0];
  assert.equal(e.aade_code, 313); assert.equal(e.path, "invoiceDetails[0].incomeClassification[0].classificationType");
  assert.deepEqual(e.allowed, ["E3_561_001", "E3_561_002", "E3_561_007"]);
  const b2 = structuredClone(SAMPLE_INVOICE); b2.invoiceDetails[0].incomeClassification[0].classificationCategory = "category1_6";
  assert.ok(precheck(b2).errors[0].allowed.includes("category1_1"));
});
await t("207 reports expected sum", () => {
  const b = structuredClone(SAMPLE_INVOICE); b.invoiceSummary.totalNetValue = 100.01; b.invoiceSummary.totalGrossValue = 124.01;
  const e = precheck(b).errors.find((x) => x.aade_code === 207); assert.deepEqual(e.allowed, ["100.00"]);
});
await t("expenses VAT_ classifications skipped from E3 combos and sums", () => {
  const b = structuredClone(SAMPLE_INVOICE); b.invoiceHeader.invoiceType = "13.1"; delete b.invoiceSummary.incomeClassification;
  b.invoiceDetails[0].incomeClassification = undefined;
  b.invoiceDetails[0].expensesClassification = [{ classificationType: "E3_102_001", classificationCategory: "category2_1", amount: 100 }, { classificationType: "VAT_361", amount: 100 }];
  const r = precheck(b); assert.equal(r.pass, true, JSON.stringify(r.errors));
});
await t("json numbers as strings", () => {
  const b = JSON.parse(JSON.stringify(SAMPLE_INVOICE), (k, v) => (typeof v === "number" ? v.toFixed(2) : v));
  b.invoiceDetails[0].lineNumber = "1"; b.invoiceDetails[0].vatCategory = "1"; b.issuer.branch = "0"; b.counterpart.branch = "0";
  assert.equal(precheck(b).pass, true, JSON.stringify(precheck(b).errors));
});

// invalid input -> clean validation errors (servePaid answers 400, no payment taken)
await t("invalid inputs", () => {
  const cases = [
    [null, "invalid_body"], [[1, 2], "invalid_body"], [{}, "invoice_not_found"], [{ foo: 1 }, "invoice_not_found"],
    [{ xml: "<InvoicesDoc><invoice><a></invoice>" }, "invalid_xml"], [{ xml: 42 }, "invalid_xml"],
    [{ xml: '<!DOCTYPE x [<!ENTITY a "b">]><InvoicesDoc/>' }, "invalid_xml"],
    [{ xml: "<InvoicesDoc><invoice><x>1</x></invoice><invoice><x>2</x></invoice></InvoicesDoc>" }, "one_invoice_per_call"],
    [{ xml: "<Foo/>" }, "invoice_not_found"],
    [{ xml: "<InvoicesDoc>" + " ".repeat(100001) + "</InvoicesDoc>" }, "input_too_large"],
    [{ ...SAMPLE_INVOICE, invoiceDetails: Array.from({ length: MAX_LINES + 1 }, (_, i) => ({ lineNumber: i + 1, netValue: 1, vatCategory: 1, vatAmount: 0.24 })) }, "too_many_lines"],
  ];
  for (const [body, err] of cases) { const v = T.validate(body); assert.equal(v.ok, false); assert.equal(v.error, err, JSON.stringify(body).slice(0, 60)); }
});
await t("xml parser", () => {
  const d = parseXml("<a><b>1 &amp; 2</b><b><![CDATA[<x>]]></b><c/></a>");
  assert.deepEqual(d.a.b, ["1 & 2", "<x>"]); assert.equal(d.a.c, "");
});

// preview: POST body or sample, charged:false, truncated, rate limited
function fakeRes() { const r = { code: 0, body: null, headers: {}, status(c) { r.code = c; return r; }, setHeader(k, v) { r.headers[k] = v; }, json(b) { r.body = b; return r; }, end() { return r; } }; return r; }
await t("preview sample + post + invalid", async () => {
  let res = fakeRes(); await servePreview({ method: "GET", headers: { "x-forwarded-for": "10.0.0.1" }, query: {} }, res);
  assert.equal(res.code, 200); assert.equal(res.body.charged, false); assert.equal(res.body.sample_invoice_used, true); assert.equal(res.body.result.pass, true); assert.equal(res.body.disclaimer, DISCLAIMER);
  const bad = JSON.parse(fs.readFileSync(path.join(FIX, "fail-313-type-category-invoice-type.json"), "utf8")).body;
  res = fakeRes(); await servePreview({ method: "POST", headers: { "x-forwarded-for": "10.0.0.1" }, query: {}, body: bad }, res);
  assert.equal(res.code, 200); assert.equal(res.body.charged, false); assert.equal(res.body.result.pass, false); assert.equal(res.body.result.errors[0].aade_code, 313);
  assert.ok(!("allowed" in res.body.result.errors[0]), "preview hides allowed values");
  res = fakeRes(); await servePreview({ method: "POST", headers: { "x-forwarded-for": "10.0.0.1" }, query: {}, body: "{not json" }, res);
  assert.equal(res.code, 400); assert.equal(res.body.charged, false);
  res = fakeRes(); await servePreview({ method: "POST", headers: { "x-forwarded-for": "10.0.0.1" }, query: {}, body: { xml: "<broken" } }, res);
  assert.equal(res.code, 400); assert.equal(res.body.error, "invalid_xml");
});
await t("preview 429 after 30/hour/IP", async () => {
  let res;
  for (let i = 0; i < 30; i++) { res = fakeRes(); await servePreview({ method: "GET", headers: { "x-forwarded-for": "10.0.0.9" }, query: {} }, res); assert.equal(res.code, 200); }
  res = fakeRes(); await servePreview({ method: "GET", headers: { "x-forwarded-for": "10.0.0.9" }, query: {} }, res);
  assert.equal(res.code, 429); assert.equal(res.body.charged, false);
});


// QA P1-1 (16 Dec 2026): xs:date exactly as XSD v2.0.2 / W3C XML Schema defines it. Cases = QA qa/date-check.txt.
const withDate = (field, d) => { const b = structuredClone(SAMPLE_INVOICE); b.invoiceHeader[field] = d; return precheck(b); };
const codesOf = (r) => r.errors.map((e) => e.aade_code + " " + e.path);
await t("101 dates: QA date-check cases (issueDate)", () => {
  const expect = { "2026-02-31": false, "2026-02-29": false, "2024-02-29": true, "2026-04-31": false, "2026-06-31": false, "2026-00-10": false, "2026-12-00": false, "2026-12-16+02:00": true, "2026-12-16Z": true, " 2026-12-16 ": false }  // whitespace rejected (QA combined-tree P2);
  for (const [d, ok] of Object.entries(expect)) {
    const r = withDate("issueDate", d);
    assert.equal(r.pass, ok, JSON.stringify(d) + " pass=" + r.pass + " errors=" + JSON.stringify(codesOf(r)));
    if (!ok) assert.deepEqual(codesOf(r), ["101 invoiceHeader.issueDate"], JSON.stringify(d));
  }
});
await t("101 dates: dispatchDate and other forms", () => {
  assert.equal(withDate("dispatchDate", "2026-02-31").pass, false);
  assert.deepEqual(codesOf(withDate("dispatchDate", "2026-02-31")), ["101 invoiceHeader.dispatchDate"]);
  for (const d of ["2026-02-31", "2026-04-31", "2026-06-31", "2026-09-31", "2026-11-31", "2024-02-30", "1900-02-29", "2026-12-16+0200", "2026-12-16+14:01", "2026-12-16-15:00", "2026-12-16+2:00", "2026-1-16", "26-12-16", "2026-12-16z", "2026-12-16+02:00:00", "2026-12-16T00:00:00", "0000-12-16", "2026-12-16+02:60", "2026-13-01", "16/12/2026"])
    assert.equal(withDate("dispatchDate", d).pass, false, "should reject " + d);
  for (const d of ["2000-02-29", "2026-12-16-05:00", "2026-12-16+14:00", "2026-12-16-14:00", "2026-12-16+00:00", "2026-12-31"])
    assert.equal(withDate("dispatchDate", d).pass, true, "should accept " + d);
  // XML input path uses the same check
  const xml = (d) => ({ xml: "<InvoicesDoc><invoice>" + "<issuer><vatNumber>090000045</vatNumber><country>GR</country><branch>0</branch></issuer>" + "<invoiceHeader><series>A</series><aa>101</aa><issueDate>" + d + "</issueDate><invoiceType>1.1</invoiceType><currency>EUR</currency></invoiceHeader>" + "</invoice></InvoicesDoc>" });
  const n1 = T.validate(xml("2026-02-31")); assert.equal(n1.ok, true);
  assert.ok(precheck(n1.value.invoice).errors.some((e) => e.aade_code === 101 && e.path === "invoiceHeader.issueDate"), "xml impossible date -> 101");
  const n2 = T.validate(xml("2026-12-16+02:00")); assert.equal(precheck(n2.value.invoice).errors.some((e) => e.path === "invoiceHeader.issueDate"), false, "xml tz date ok");
});

// QA P2 (16 Dec 2026): "+100" decimal and EL-prefixed AFM
await t("P2 +100 decimal and EL AFM prefix", () => {
  const b = structuredClone(SAMPLE_INVOICE); b.invoiceDetails[0].netValue = "+100";
  assert.equal(precheck(b).pass, true, JSON.stringify(codesOf(precheck(b))));
  assert.equal(afmValid("EL090000045"), true); assert.equal(afmValid("el090000045"), true); assert.equal(afmValid("EL100000004"), false); assert.equal(afmValid("EL000000000"), false);
  const c = structuredClone(SAMPLE_INVOICE); c.issuer.vatNumber = "EL090000045";
  assert.equal(precheck(c).pass, true, JSON.stringify(codesOf(precheck(c))));
});

// QA P2: MCP schema lists paymentMethods; discovery serviceName wording
await t("P2 MCP schema paymentMethods + serviceName wording", async () => {
  const { toolList } = await import("../api/mcp-x402.mjs");
  const e = toolList().find((x) => x.name === "mydata_precheck");
  assert.ok(e && e.inputSchema.properties.paymentMethods, "paymentMethods in MCP schema");
  const meta = await import("../api/_lib/x402-discovery-meta.mjs");
  const sn = meta.discoveryFor ? meta.discoveryFor(T).serviceName : null;
  if (sn) { assert.equal(sn, "Greek myDATA e-invoice precheck (AADE rules)"); assert.ok(!/AADE\s+(e-invoice\s+)?validation/i.test(sn)); }
});

// QA P2: disclaimer as a top-level field on this tool's 402 and on the shared preview rate-limit 429
await t("P2 disclaimer on 402 body and shared 429 (mydata only)", async () => {
  process.env.SIPI_X402_PAY_TO_WALLET ||= "0x000000000000000000000000000000000000dEaD";
  const { default: handler } = await import("../api/x402/[tool].mjs");
  const rl = await import("../api/_lib/preview-rate-limit.mjs");
  const call = async (tool, method = "POST", ip = "10.9.0.1") => { const rr = fakeRes(); await handler({ method, headers: { "x-forwarded-for": ip }, query: { tool }, body: {}, url: "/api/x402/" + tool }, rr); return rr; };
  let res = await call("mydata-precheck");
  assert.equal(res.code, 402); assert.equal(res.body.disclaimer, DISCLAIMER); assert.equal(res.body.accepts[0].amount, "10000");
  res = await call("mydata-precheck", "GET");
  assert.equal(res.code, 402); assert.equal(res.body.disclaimer, DISCLAIMER);
  res = await call("vat-check", "GET");
  assert.equal(res.code, 402); assert.equal(res.body.disclaimer, undefined, "other tools' 402 unchanged");
  if (rl._resetPreviewRateLimit) rl._resetPreviewRateLimit();
  // shared limit = 120 per 5 min per IP across all previews; this tool's own limit (30/hour) answers first,
  // so fill the shared counter with another preview slug from the same IP.
  let last = null;
  for (let i = 0; i < 121; i++) await call("vat-check-preview", "GET", "10.9.0.77");
  last = await call("mydata-precheck-preview", "GET", "10.9.0.77");
  assert.equal(last.code, 429); assert.equal(last.body.error, "preview_rate_limited"); assert.equal(last.body.disclaimer, DISCLAIMER);
  if (rl._resetPreviewRateLimit) rl._resetPreviewRateLimit();
  last = null;
  for (let i = 0; i < 122; i++) last = await call("vat-check-preview", "GET", "10.9.0.78");
  assert.equal(last.code, 429);
  if (last && last.code === 429) assert.equal(last.body.disclaimer, undefined, "other previews' 429 unchanged");
  if (rl._resetPreviewRateLimit) rl._resetPreviewRateLimit();
});


// QA P2 (combined tree, 16 Dec 2026): whitespace around dates and empty optional dispatchDate are rejected
await t("P2 dates: whitespace and empty dispatchDate rejected", () => {
  for (const d of [" 2026-12-16", "2026-12-16 ", " 2026-12-16 ", "\t2026-12-16", "2026-12-16\n", " 2026-12-16+02:00 "]) {
    const r = withDate("issueDate", d);
    assert.equal(r.pass, false, "should reject " + JSON.stringify(d));
    assert.deepEqual(codesOf(r), ["101 invoiceHeader.issueDate"]);
    const r2 = withDate("dispatchDate", d);
    assert.equal(r2.pass, false, "dispatchDate should reject " + JSON.stringify(d));
  }
  for (const d of ["", " ", "\t"]) {
    const r = withDate("dispatchDate", d);
    assert.equal(r.pass, false, "empty dispatchDate " + JSON.stringify(d));
    assert.deepEqual(codesOf(r), ["101 invoiceHeader.dispatchDate"]);
  }
  const r0 = withDate("issueDate", "");
  assert.equal(r0.pass, false); assert.ok(codesOf(r0).includes("101 invoiceHeader.issueDate"));
  // absent dispatchDate stays fine; clean dates still pass
  const b = structuredClone(SAMPLE_INVOICE); delete b.invoiceHeader.dispatchDate;
  assert.equal(precheck(b).pass, true);
  assert.equal(withDate("dispatchDate", "2026-12-16").pass, true);
  assert.equal(xsDateValid(""), false); assert.equal(xsDateValid(" 2026-12-16 "), false); assert.equal(xsDateValid("2026-12-16"), true);
});

// QA P2: EL-prefixed AFM -> check digit after stripping EL, plus non-blocking warning
await t("P2 EL AFM prefix warning (non-blocking)", () => {
  const c = structuredClone(SAMPLE_INVOICE); c.issuer.vatNumber = "EL090000045";
  const r = precheck(c);
  assert.equal(r.pass, true, JSON.stringify(codesOf(r)));
  assert.ok(r.warnings.some((w) => w.rule === "afm_el_prefix" && w.path === "issuer.vatNumber"), "warning present");
  const d = structuredClone(SAMPLE_INVOICE); d.issuer.vatNumber = "EL100000004";
  const r2 = precheck(d);
  assert.equal(r2.pass, false); assert.ok(codesOf(r2).includes("202 issuer.vatNumber"));
  assert.ok(!r2.warnings.some((w) => w.rule === "afm_el_prefix"), "no warning when the check digit fails");
  assert.ok(!precheck(SAMPLE_INVOICE).warnings.some((w) => w.rule === "afm_el_prefix"), "no warning without prefix");
});

// wording: "certif"/"guarantee"/"εγγυ" appear only inside the approved fixed disclaimer
await t("wording", async () => {
  const strip = (s) => s.split(DISCLAIMER).join("");
  const blobs = [T.description, T.serviceName, JSON.stringify(T.params), JSON.stringify((await T.run(T.validate(T.exampleQuery).value)).result)];
  for (const f of files) { const fx = JSON.parse(fs.readFileSync(path.join(FIX, f), "utf8")); blobs.push(JSON.stringify(precheck(T.validate(fx.body).value.invoice))); }
  for (const b of blobs) assert.ok(!/certif|guarantee|εγγυ/i.test(strip(b)), "banned word outside disclaimer");
});

console.log("PASS: " + pass + " FAIL: " + fail);
process.exit(fail ? 1 : 0);
