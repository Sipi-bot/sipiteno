// myDATA Precheck: deterministic pre-submission check of one Greek myDATA invoice
// against rules published by ΑΑΔΕ (myDATA API Documentation v2.0.2, Sep 2026; XSD v2.0.2;
// classification combinations xlsx v2.0.2). Scope = /workspace/pm-cuts/mydata-precheck-2026-12-16.md
// (approved by Maryan 16 Dec 2026 22:16 Athens). No AADE calls, no storage, no LLM.
// Rule data: ./mydata-aade-data.mjs (transcribed unchanged from the AADE files; source: ΑΑΔΕ).
import { AADE_SOURCE, AADE_XSD, AADE_COMBINATIONS } from "./mydata-aade-data.mjs";

export const AADE_DOC_VERSION = "2.0.2";
export const DISCLAIMER = "Unofficial pre-check based on AADE myDATA API Documentation v2.0.2 (Sep 2026). Not affiliated with or certified by AADE. A pass does not guarantee AADE acceptance. Nothing is sent to AADE.";
export const MAX_CHARS = 100000; // max input size (JSON body or xml string)
export const MAX_LINES = 200; // max invoiceDetails lines

const SRC_DOC = "AADE myDATA API Documentation v2.0.2 (Sep 2026)";
const SRC_XSD = "AADE XSD v2.0.2 (v2.0.2XSDs_0.zip)";
const SRC_XLS = "AADE syndiasmoi_xaraktirismwn_v2.0.2_0.xlsx";
// AADE doc §8.2 (Κατηγορία Φ.Π.Α.): code -> rate. 7 = Άνευ ΦΠΑ (0%), 8 = Εγγραφές χωρίς ΦΠΑ.
const VAT_RATES = { 1: 0.24, 2: 0.13, 3: 0.06, 4: 0.17, 5: 0.09, 6: 0.04, 7: 0, 8: 0, 9: 0.03, 10: 0.04 };

// ---------- minimal XML -> object (no attributes kept, namespace prefixes dropped) ----------
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
function decodeEnt(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e]);
}
export function parseXml(xml) {
  let s = String(xml).replace(/^\uFEFF/, "");
  s = s.replace(/<\?[\s\S]*?\?>/g, "").replace(/<!--[\s\S]*?-->/g, "");
  if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw new Error("doctype_not_allowed");
  const root = { children: {} };
  const stack = [{ name: "#root", node: root, text: "" }];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w.\-]*:)?([A-Za-z_][\w.\-]*)((?:\s+[^\s=\/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|(<)/g;
  let m;
  while ((m = re.exec(s))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) { top.text += m[1]; continue; }
    if (m[8]) throw new Error("malformed_xml");
    if (m[7] !== undefined) { top.text += decodeEnt(m[7]); continue; }
    const name = m[4];
    if (m[2] === "/") {
      if (stack.length < 2 || top.name !== name) throw new Error("malformed_xml: unexpected </" + name + ">");
      stack.pop();
      const parent = stack[stack.length - 1].node;
      const val = Object.keys(top.node.children).length ? top.node.children : top.text.trim();
      addChild(parent, name, val);
      continue;
    }
    const entry = { name, node: { children: {} }, text: "" };
    if (m[6] === "/") { addChild(top.node, name, ""); continue; }
    stack.push(entry);
  }
  if (stack.length !== 1) throw new Error("malformed_xml: unclosed <" + stack[stack.length - 1].name + ">");
  return root.children;
}
function addChild(node, name, val) {
  const c = node.children;
  if (c[name] === undefined) c[name] = val;
  else if (Array.isArray(c[name]) && c[name].__multi) c[name].push(val);
  else { const a = [c[name], val]; Object.defineProperty(a, "__multi", { value: true }); c[name] = a; }
}

// ---------- helpers ----------
const arr = (v) => (v === undefined || v === null || v === "" ? [] : Array.isArray(v) ? v : [v]);
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const present = (v) => v !== undefined && v !== null && !(typeof v === "string" && v.trim() === "");
const DEC = /^[+-]?\d+(\.\d+)?$/; // xs:decimal allows a leading + (QA P2, 16 Dec 2026)
const toNum = (v) => (typeof v === "number" ? v : DEC.test(String(v).trim()) ? Number(String(v).trim()) : NaN);
const cents = (v) => Math.round(toNum(v) * 100);
const fmt = (c) => (c / 100).toFixed(2);
const cap = (a, n = 60) => (a.length > n ? a.slice(0, n).concat(["…(" + (a.length - n) + " more)"]) : a);

export function afmValid(v) {
  // Optional "EL" country prefix (QA P2, 16 Dec 2026) is stripped before the check digit.
  const s = String(v || "").trim().replace(/^EL/i, "");
  if (!/^\d{9}$/.test(s) || s === "000000000") return false;
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += Number(s[i]) * 2 ** (8 - i);
  return (sum % 11) % 10 === Number(s[8]);
}

// xs:date as defined by W3C XML Schema (used unchanged by AADE XSD v2.0.2):
//   '-'? yyyy '-' mm '-' dd (timezone)?   timezone = 'Z' | ('+' | '-') hh ':' mm
// no year 0000; real day-of-month incl. leap years; timezone -14:00..+14:00.
// Verified against lxml XMLSchema on the official AADE XSD (QA P1-1, 16 Dec 2026).
export function xsDateValid(v) {
  // QA P2 (combined tree, 16 Dec 2026): leading/trailing whitespace and empty values are rejected,
  // matching lxml validation against the official AADE XSD.
  const s = String(v);
  const m = /^(-?)(\d{4,})-(\d{2})-(\d{2})(Z|[+-]\d{2}:\d{2})?$/.exec(s);
  if (!m) return false;
  const ys = m[2];
  if (ys.length > 4 && ys[0] === "0") return false;
  const y = (m[1] ? -1 : 1) * Number(ys);
  if (y === 0) return false;
  const mo = Number(m[3]), d = Number(m[4]);
  if (mo < 1 || mo > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const dim = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1];
  if (d > dim) return false;
  const tz = m[5];
  if (tz && tz !== "Z") {
    const hh = Number(tz.slice(1, 3)), mm = Number(tz.slice(4, 6));
    if (mm > 59 || hh > 14 || (hh === 14 && mm !== 0)) return false;
  }
  return true;
}

// ---------- XSD v2.0.2 structure subset ----------
const ENUMS = AADE_XSD.enums;
const FACETS = AADE_XSD.facets;
const EL = AADE_XSD.elements;
const TYPE_ENUM = { "inv:InvoiceType": "InvoiceType", "inv:CountryType": "CountryType", "inv:CurrencyType": "CurrencyType", "inv:FuelCodes": "FuelCodes" };
function checkValue(path, v, def, errs) {
  const t = def.type || "xs:string";
  const bad = (why, allowed) => errs.push(mkErr("xsd_structure", 101, path, v, allowed || [], why, SRC_XSD));
  if (isObj(v) || Array.isArray(v)) {
    if (/^(inv|icls|ecls):/.test(t) && !TYPE_ENUM[t] && !FACETS[t.split(":")[1]]) return; // complex type, checked elsewhere
    return bad("expected a single value for " + def.name);
  }
  const s = String(v).trim();
  if (TYPE_ENUM[t]) { const en = ENUMS[TYPE_ENUM[t]]; if (!en.includes(s)) bad("value not in XSD enumeration " + TYPE_ENUM[t], cap(en)); return; }
  const fname = t.includes(":") && !t.startsWith("xs:") ? t.split(":")[1] : null;
  const f = fname ? FACETS[fname] : def;
  const base = fname ? (f && f.base) || "xs:string" : t;
  if (base === "xs:int" || base === "xs:long" || base === "xs:byte") {
    if (!/^-?\d+$/.test(s)) return bad(def.name + " must be an integer");
  } else if (base === "xs:decimal") {
    if (!DEC.test(s)) return bad(def.name + " must be a decimal number");
    const fd = f && f.fractionDigits ? Number(f.fractionDigits) : null;
    if (fd !== null && (s.split(".")[1] || "").length > fd) return bad(def.name + " allows at most " + fd + " decimal places");
  } else if (base === "xs:boolean") {
    if (!["true", "false", "1", "0"].includes(s)) return bad(def.name + " must be true/false");
  } else if (base === "xs:date") {
    // xs:date lexical form (XSD v2.0.2 = W3C XML Schema): real calendar date, optional timezone Z or +/-hh:mm.
    if (!xsDateValid(String(v))) return bad(def.name + " must be a valid xs:date: YYYY-MM-DD with an optional timezone (Z or +/-hh:mm)");
  } else if (base === "xs:time") {
    if (!/^\d{2}:\d{2}(:\d{2})?/.test(s)) return bad(def.name + " must be a time hh:mm:ss");
  }
  if (!f) return;
  const n = toNum(s);
  if (f.minInclusive !== undefined && n < Number(f.minInclusive)) return bad(def.name + " must be >= " + f.minInclusive);
  if (f.maxInclusive !== undefined && n > Number(f.maxInclusive)) return bad(def.name + " must be <= " + f.maxInclusive);
  if (f.minExclusive !== undefined && !(n > Number(f.minExclusive))) return bad(def.name + " must be > " + f.minExclusive);
  if (f.maxLength !== undefined && s.length > Number(f.maxLength)) return bad(def.name + " max length " + f.maxLength);
  if (f.length !== undefined && s.length !== Number(f.length)) return bad(def.name + " length must be " + f.length);
}
function checkComplex(path, obj, typeName, errs) {
  if (!isObj(obj)) { errs.push(mkErr("xsd_structure", 101, path, obj, [], typeName + " must be an object", SRC_XSD)); return; }
  for (const def of EL[typeName]) {
    const v = obj[def.name];
    if (def.type === "xs:date" && v !== undefined && v !== null && !Array.isArray(v) && !present(v)) {
      // optional date element present but empty (e.g. dispatchDate "") is not a valid xs:date
      errs.push(mkErr("xsd_structure", 101, path + "." + def.name, v, [], def.name + " must be a valid xs:date: YYYY-MM-DD with an optional timezone (Z or +/-hh:mm)", SRC_XSD));
      continue;
    }
    if (!present(v) || (Array.isArray(v) && !v.length)) {
      if (def.minOccurs !== "0") errs.push(mkErr("xsd_structure", 101, path + "." + def.name, null, [], "required element " + def.name + " is missing", SRC_XSD));
      continue;
    }
    if (def.type === "inv:AddressType") { checkComplex(path + "." + def.name, v, "AddressType", errs); continue; }
    if (/Classification/.test(def.name)) continue; // checked by classification rules
    const vals = def.maxOccurs === "unbounded" ? arr(v) : [v];
    if (def.maxOccurs !== "unbounded" && Array.isArray(v)) { errs.push(mkErr("xsd_structure", 101, path + "." + def.name, "(" + v.length + " values)", [], def.name + " may occur once", SRC_XSD)); continue; }
    vals.forEach((x, i) => checkValue(path + "." + def.name + (vals.length > 1 ? "[" + i + "]" : ""), x, def, errs));
  }
}
const ICAT = ENUMS.IncomeClassificationCategoryType, ITYPE = ENUMS.IncomeClassificationValueType;
const ECAT = ENUMS.ExpensesClassificationCategoryType, ETYPE = ENUMS.ExpensesClassificationValueType;
function checkClassStructure(path, c, side, errs) {
  if (!isObj(c)) { errs.push(mkErr("xsd_structure", 101, path, c, [], "classification must be an object", SRC_XSD)); return false; }
  const cats = side === "income" ? ICAT : ECAT, types = side === "income" ? ITYPE : ETYPE;
  let ok = true;
  if (side === "income" && !present(c.classificationCategory)) { errs.push(mkErr("xsd_structure", 101, path + ".classificationCategory", null, [], "required element classificationCategory is missing", SRC_XSD)); ok = false; }
  if (present(c.classificationCategory) && !cats.includes(String(c.classificationCategory).trim())) { errs.push(mkErr("xsd_structure", 101, path + ".classificationCategory", c.classificationCategory, cats, "value not in XSD enumeration", SRC_XSD)); ok = false; }
  if (present(c.classificationType) && !types.includes(String(c.classificationType).trim())) { errs.push(mkErr("xsd_structure", 101, path + ".classificationType", c.classificationType, cap(types), "value not in XSD enumeration", SRC_XSD)); ok = false; }
  if (!present(c.amount)) { errs.push(mkErr("xsd_structure", 101, path + ".amount", null, [], "required element amount is missing", SRC_XSD)); ok = false; }
  else checkValue(path + ".amount", c.amount, { name: "amount", type: "inv:AmountType" }, errs);
  return ok;
}

function mkErr(rule, code, path, got, allowed, message, source) {
  const e = { rule, aade_code: code, path, got: got === undefined ? null : got, allowed: allowed || [], message, source, aade_doc_version: AADE_DOC_VERSION };
  if (code === null) delete e.aade_code;
  return e;
}

// ---------- classification combinations (AADE xlsx, interpreted) ----------
const NOTE_ALL_ABOVE = "είναι επιτρεπτοί οι παραπάνω χαρακτηρισμοί ανά τιμή ΣΤ.9";
const NOTE_EMPTY = "ή κενό";
const NO_E3 = [/^Δεν ενημερώνει E3/, /^Δεν γίνεται χαρακτηρισμός E3/, /δεν ενημερώνει το E3/];
const NOTE_CORRELATED = /^Επιτρέπονται οι συνδυασμοί εκείνων των τιμών που επιτρέπονται για τον τύπο του συσχετιζόμενου/;
function buildRules(sheet, side) {
  const out = {};
  const seen = new Set();
  for (const c of sheet[side] || []) {
    const r = out[c.category] || (out[c.category] = { codes: new Set(), empty: false, noE3: false, notes: [] });
    for (const v of c.values) {
      if (/^E3_/.test(v)) { r.codes.add(v); seen.add(v); }
      else if (v === NOTE_ALL_ABOVE) { for (const x of seen) r.codes.add(x); r.notes.push(v); }
      else if (v.trim() === NOTE_EMPTY) r.empty = true;
      else if (NO_E3.some((re) => re.test(v))) { r.noE3 = true; r.empty = true; r.notes.push(v); }
      else r.notes.push(v);
    }
    if (c.category === "category3" && !r.codes.size) { r.empty = true; }
  }
  return out;
}
const RULES = {};
const GLOBAL = { income: {}, expenses: {} };
for (const [type, sheet] of Object.entries(AADE_COMBINATIONS)) {
  RULES[type] = { income: buildRules(sheet, "income"), expenses: buildRules(sheet, "expenses"), correlated: (sheet.notes || []).some((n) => NOTE_CORRELATED.test(n.text)) };
  for (const side of ["income", "expenses"]) for (const [cat, r] of Object.entries(RULES[type][side])) {
    const g = GLOBAL[side][cat] || (GLOBAL[side][cat] = new Set());
    for (const x of r.codes) g.add(x);
  }
}
export function allowedFor(invoiceType, side, category) {
  const t = RULES[invoiceType];
  if (!t) return null;
  const r = t[side][category];
  return r ? { codes: [...r.codes], empty: r.empty, noE3: r.noE3 } : null;
}

// ---------- input normalisation ----------
export function normalizeInput(q) {
  if (!isObj(q)) return { ok: false, error: "invalid_body", hint: "POST a JSON object: the invoice (invoiceHeader, issuer, counterpart, invoiceDetails[], invoiceSummary) or {\"xml\":\"<InvoicesDoc>…</InvoicesDoc>\"}" };
  let size;
  try { size = JSON.stringify(q).length; } catch { return { ok: false, error: "invalid_body" }; }
  if (size > MAX_CHARS + 2000) return { ok: false, error: "input_too_large", hint: "max " + MAX_CHARS + " characters" };
  let inv, inputFormat = "json";
  if (present(q.xml)) {
    if (typeof q.xml !== "string") return { ok: false, error: "invalid_xml", hint: "xml must be a string" };
    if (q.xml.length > MAX_CHARS) return { ok: false, error: "input_too_large", hint: "xml max " + MAX_CHARS + " characters" };
    let doc;
    try { doc = parseXml(q.xml); } catch (e) { return { ok: false, error: "invalid_xml", hint: String(e.message || e).slice(0, 120) }; }
    inputFormat = "xml";
    if (doc.InvoicesDoc !== undefined) {
      const list = arr(isObj(doc.InvoicesDoc) ? doc.InvoicesDoc.invoice : undefined);
      if (list.length !== 1) return { ok: false, error: list.length ? "one_invoice_per_call" : "invoice_not_found", hint: "send exactly one <invoice> inside <InvoicesDoc>" };
      inv = list[0];
    } else if (doc.invoice !== undefined) {
      if (Array.isArray(doc.invoice)) return { ok: false, error: "one_invoice_per_call" };
      inv = doc.invoice;
    } else return { ok: false, error: "invoice_not_found", hint: "expected <InvoicesDoc><invoice>…</invoice></InvoicesDoc>" };
  } else {
    inv = isObj(q.invoice) ? q.invoice : q;
    if (!present(inv.invoiceHeader) && !present(inv.invoiceDetails)) return { ok: false, error: "invoice_not_found", hint: "expected invoiceHeader, invoiceDetails[] and invoiceSummary (myDATA field names) or {\"xml\":\"…\"}" };
  }
  if (!isObj(inv)) return { ok: false, error: "invoice_not_found" };
  if (arr(inv.invoiceDetails).length > MAX_LINES) return { ok: false, error: "too_many_lines", hint: "max " + MAX_LINES + " invoiceDetails lines per call" };
  return { ok: true, value: { invoice: inv, input_format: inputFormat } };
}

// ---------- the precheck ----------
export function precheck(inv) {
  const errors = [], warnings = [];
  const warn = (rule, path, got, message, source, allowed) => warnings.push({ rule, path, got: got === undefined ? null : got, allowed: allowed || [], message, source, aade_doc_version: AADE_DOC_VERSION });

  // 1. structure (XSD v2.0.2 subset)
  for (const def of EL.AadeBookInvoiceType) {
    if (def.minOccurs === "0") continue;
    if (["paymentMethodDetails", "taxes", "deliveryEvents"].includes(def.name)) continue; // nested in optional wrappers
    const v = inv[def.name];
    if (!present(v) || (Array.isArray(v) && !v.length)) errors.push(mkErr("xsd_structure", 101, def.name, null, [], "required element " + def.name + " is missing", SRC_XSD));
  }
  for (const p of ["issuer", "counterpart"]) if (present(inv[p])) checkComplex(p, inv[p], "PartyType", errors);
  if (present(inv.invoiceHeader)) checkComplex("invoiceHeader", inv.invoiceHeader, "InvoiceHeaderType", errors);
  if (present(inv.invoiceSummary)) checkComplex("invoiceSummary", inv.invoiceSummary, "InvoiceSummaryType", errors);
  const lines = arr(inv.invoiceDetails);
  lines.forEach((l, i) => checkComplex("invoiceDetails[" + i + "]", l, "InvoiceRowType", errors));
  const header = isObj(inv.invoiceHeader) ? inv.invoiceHeader : {};
  const invoiceType = present(header.invoiceType) ? String(header.invoiceType).trim() : null;

  // 2. Greek VAT number (ΑΦΜ) check digit
  for (const p of ["issuer", "counterpart"]) {
    const party = inv[p];
    if (isObj(party) && String(party.country || "").trim() === "GR" && present(party.vatNumber) && !afmValid(party.vatNumber))
      errors.push(mkErr("afm_check_digit", 202, p + ".vatNumber", party.vatNumber, [], "Invalid Greek VAT number (ΑΦΜ check digit or format)", SRC_DOC));
    else if (isObj(party) && String(party.country || "").trim() === "GR" && present(party.vatNumber) && /^EL/i.test(String(party.vatNumber).trim()))
      warn("afm_el_prefix", p + ".vatNumber", party.vatNumber, "Greek VAT number has an 'EL' prefix: the check digit was checked after removing it, but AADE myDATA samples use the 9-digit AFM without the EL prefix. Warning only.", SRC_XSD, ["9 digits, no EL prefix"]);
  }

  // 3. totals and 4. VAT per line
  const sum = { net: 0, vat: 0 };
  let numericLines = true;
  lines.forEach((l, i) => {
    if (!isObj(l)) return;
    const net = toNum(l.netValue), vat = toNum(l.vatAmount);
    if (Number.isNaN(net) || Number.isNaN(vat)) { numericLines = false; return; }
    sum.net += cents(l.netValue); sum.vat += cents(l.vatAmount);
    const cat = Number(String(l.vatCategory ?? "").trim());
    if (cat === 7 && !present(l.vatExemptionCategory))
      errors.push(mkErr("vat_exemption_required", 217, "invoiceDetails[" + i + "].vatExemptionCategory", null, [], "When vatCategory has value 7, element vatExemptionCategory is mandatory", SRC_DOC));
    if (VAT_RATES[cat] !== undefined) {
      const expected = Math.round(cents(l.netValue) * VAT_RATES[cat]);
      if (Math.abs(expected - cents(l.vatAmount)) > 1)
        warn("vat_amount_vs_rate", "invoiceDetails[" + i + "].vatAmount", l.vatAmount, "vatAmount " + fmt(cents(l.vatAmount)) + " differs from netValue x " + (VAT_RATES[cat] * 100) + "% = " + fmt(expected) + " (vatCategory " + cat + ", AADE doc §8.2). Warning only, not an AADE error code.", SRC_DOC, [fmt(expected)]);
    }
  });
  const s = isObj(inv.invoiceSummary) ? inv.invoiceSummary : null;
  if (s && numericLines && lines.length) {
    if (!Number.isNaN(toNum(s.totalNetValue)) && cents(s.totalNetValue) !== sum.net)
      errors.push(mkErr("sum_net_values", 207, "invoiceSummary.totalNetValue", s.totalNetValue, [fmt(sum.net)], "The sum of net values of the invoice lines doesn't match with total net value of the invoice", SRC_DOC));
    if (!Number.isNaN(toNum(s.totalVatAmount)) && cents(s.totalVatAmount) !== sum.vat)
      errors.push(mkErr("sum_vat_amounts", 209, "invoiceSummary.totalVatAmount", s.totalVatAmount, [fmt(sum.vat)], "The sum of vat amount of the invoice lines doesn't match with total vat amount of the invoice", SRC_DOC));
  }
  if (s) {
    const k = ["totalNetValue", "totalVatAmount", "totalOtherTaxesAmount", "totalStampDutyAmount", "totalFeesAmount", "totalWithheldAmount", "totalDeductionsAmount", "totalGrossValue"];
    if (k.every((x) => !Number.isNaN(toNum(s[x])))) {
      const g = cents(s.totalNetValue) + cents(s.totalVatAmount) + cents(s.totalOtherTaxesAmount) + cents(s.totalStampDutyAmount) + cents(s.totalFeesAmount) - cents(s.totalWithheldAmount) - cents(s.totalDeductionsAmount);
      if (g !== cents(s.totalGrossValue))
        errors.push(mkErr("gross_value", 203, "invoiceSummary.totalGrossValue", s.totalGrossValue, [fmt(g)], "Gross Value doesn't match with sum of net value plus taxes (net + VAT + other taxes + stamp duty + fees - withheld - deductions)", SRC_DOC));
    }
  }

  // 5. classifications (AADE combinations xlsx v2.0.2)
  const t = invoiceType ? RULES[invoiceType] : null;
  let comboNote = null;
  if (invoiceType && !t) comboNote = "no AADE combination sheet for invoice type " + invoiceType + "; combination checks skipped";
  else if (t && t.correlated) comboNote = "for invoice type " + invoiceType + " AADE allows the combinations of the correlated invoice's type; combination checks skipped in v1";
  let comboWarned = false;
  lines.forEach((l, i) => {
    if (!isObj(l)) return;
    for (const side of ["income", "expenses"]) {
      const key = side === "income" ? "incomeClassification" : "expensesClassification";
      const list = arr(l[key]);
      if (!list.length) continue;
      let total = 0, counted = 0, structOk = true;
      list.forEach((c, j) => {
        const path = "invoiceDetails[" + i + "]." + key + (list.length > 1 || Array.isArray(l[key]) ? "[" + j + "]" : "");
        if (!checkClassStructure(path, c, side, errors)) { structOk = false; return; }
        const type = present(c.classificationType) ? String(c.classificationType).trim() : null;
        const cat = present(c.classificationCategory) ? String(c.classificationCategory).trim() : null;
        const isVat = type && /VAT_/.test(type);
        if (!isVat) { total += cents(c.amount); counted++; }
        if (isVat || !cat || !invoiceType) return;
        if (comboNote) { if (!comboWarned) { warn("classification_combinations_not_checked", "invoiceHeader.invoiceType", invoiceType, comboNote, SRC_XLS); comboWarned = true; } return; }
        const r = t[side][cat];
        if (!r) {
          errors.push(mkErr("category_vs_invoice_type", 308, path + ".classificationCategory", cat, Object.keys(t[side]), "Classification category " + cat + " is forbidden for invoice type " + invoiceType, SRC_XLS));
          return;
        }
        if (type === null) {
          if (!r.empty) errors.push(mkErr("type_category_invoice_type", 313, path + ".classificationType", null, cap([...r.codes]), "classificationType is required for category " + cat + " on invoice type " + invoiceType + " (AADE table lists no empty value)", SRC_XLS));
          return;
        }
        if (r.noE3) { errors.push(mkErr("type_category_invoice_type", 313, path + ".classificationType", type, [], "Classification type " + type + " is forbidden for category " + cat + " combined with invoice type " + invoiceType + " (AADE table: " + r.notes.join(" / ") + ")", SRC_XLS)); return; }
        if (!r.codes.has(type)) {
          const g = GLOBAL[side][cat];
          if (!g || !g.has(type)) errors.push(mkErr("type_vs_category", 307, path + ".classificationType", type, cap([...r.codes]), "Classification type " + type + " is forbidden for classification category " + cat, SRC_XLS));
          else errors.push(mkErr("type_category_invoice_type", 313, path + ".classificationType", type, cap([...r.codes]), "Classification type " + type + " is forbidden for category " + cat + " combined with invoice type " + invoiceType, SRC_XLS));
        }
      });
      if (structOk && counted && !Number.isNaN(toNum(l.netValue)) && total !== cents(l.netValue))
        errors.push(mkErr("classification_sum", 306, "invoiceDetails[" + i + "]." + key, fmt(total), [fmt(cents(l.netValue))], "Invoice line " + (l.lineNumber ?? i + 1) + ": sum of classifications is not equal to line's net value", SRC_DOC));
    }
  });

  return {
    pass: errors.length === 0,
    invoice_type: invoiceType,
    lines: lines.length,
    errors,
    warnings,
    checks: ["xsd_structure(101, subset)", "afm_check_digit(202)", "sum_net_values(207)", "sum_vat_amounts(209)", "gross_value(203)", "vat_exemption_required(217)", "vat_amount_vs_rate(warning)", "category_vs_invoice_type(308)", "type_vs_category(307)", "type_category_invoice_type(313)", "classification_sum(306)"],
    aade_doc_version: AADE_DOC_VERSION,
    source: { publisher: AADE_SOURCE.publisher, page: AADE_SOURCE.page, version: AADE_SOURCE.version, files: AADE_SOURCE.files },
    method: "deterministic rules (no model), nothing sent to AADE, nothing stored",
    disclaimer: DISCLAIMER,
  };
}

const SAMPLE_INVOICE = {
  issuer: { vatNumber: "090000045", country: "GR", branch: 0 },
  counterpart: { vatNumber: "100000003", country: "GR", branch: 0, address: { postalCode: "10184", city: "ATHINA" } },
  invoiceHeader: { series: "A", aa: "101", issueDate: "2026-12-16", invoiceType: "1.1", currency: "EUR" },
  paymentMethods: { paymentMethodDetails: [{ type: 3, amount: 124.0 }] },
  invoiceDetails: [
    { lineNumber: 1, netValue: 100.0, vatCategory: 1, vatAmount: 24.0, incomeClassification: [{ classificationType: "E3_561_001", classificationCategory: "category1_1", amount: 100.0 }] },
  ],
  invoiceSummary: { totalNetValue: 100.0, totalVatAmount: 24.0, totalWithheldAmount: 0, totalFeesAmount: 0, totalStampDutyAmount: 0, totalOtherTaxesAmount: 0, totalDeductionsAmount: 0, totalGrossValue: 124.0, incomeClassification: [{ classificationType: "E3_561_001", classificationCategory: "category1_1", amount: 100.0 }] },
};
export { SAMPLE_INVOICE };

// Flat-string example for the query-string contract (GET previews, llms, docs):
// one xml param carrying the same sample invoice as SAMPLE_INVOICE.
const SAMPLE_XML = [
  "<InvoicesDoc><invoice>",
  "<issuer><vatNumber>090000045</vatNumber><country>GR</country><branch>0</branch></issuer>",
  "<counterpart><vatNumber>100000003</vatNumber><country>GR</country><branch>0</branch>",
  "<address><postalCode>10184</postalCode><city>ATHINA</city></address></counterpart>",
  "<invoiceHeader><series>A</series><aa>101</aa><issueDate>2026-12-16</issueDate><invoiceType>1.1</invoiceType><currency>EUR</currency></invoiceHeader>",
  "<paymentMethods><paymentMethodDetails><type>3</type><amount>124.00</amount></paymentMethodDetails></paymentMethods>",
  "<invoiceDetails><lineNumber>1</lineNumber><netValue>100.00</netValue><vatCategory>1</vatCategory><vatAmount>24.00</vatAmount>",
  "<incomeClassification><classificationType>E3_561_001</classificationType><classificationCategory>category1_1</classificationCategory><amount>100.00</amount></incomeClassification></invoiceDetails>",
  "<invoiceSummary><totalNetValue>100.00</totalNetValue><totalVatAmount>24.00</totalVatAmount><totalWithheldAmount>0</totalWithheldAmount>",
  "<totalFeesAmount>0</totalFeesAmount><totalStampDutyAmount>0</totalStampDutyAmount><totalOtherTaxesAmount>0</totalOtherTaxesAmount>",
  "<totalDeductionsAmount>0</totalDeductionsAmount><totalGrossValue>124.00</totalGrossValue>",
  "<incomeClassification><classificationType>E3_561_001</classificationType><classificationCategory>category1_1</classificationCategory><amount>100.00</amount></incomeClassification></invoiceSummary>",
  "</invoice></InvoicesDoc>",
].join("");

export const mydataPrecheckTool = {
  slug: "mydata-precheck",
  path: "/api/x402/mydata-precheck",
  method: "POST",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno myDATA Precheck (Greek e-invoice pre-submission check)",
  tags: ["mydata", "aade", "greece", "e-invoicing", "invoice-validation", "vat", "e3-classification", "no-llm"],
  description:
    "Pre-check one Greek myDATA invoice before you send it to AADE: XSD v2.0.2 structure (subset), ΑΦΜ check digit, line and summary totals, VAT exemption, and income/expense classification combinations (E3) per invoice type from AADE's v2.0.2 table. Returns pass/fail per rule with field path, allowed values and the AADE doc version. POST JSON invoice or {xml}. Unofficial; nothing sent to AADE. $0.01 USDC on Base.",
  params: {
    invoiceHeader: { type: "object", description: "myDATA invoiceHeader object (series, aa, issueDate, invoiceType, currency…)" },
    issuer: { type: "object", description: "myDATA issuer PartyType (vatNumber, country, branch)" },
    counterpart: { type: "object", description: "myDATA counterpart PartyType (optional)" },
    paymentMethods: { type: "object", description: "myDATA paymentMethods (optional; not checked in v1)" },
    invoiceDetails: { type: "array", description: "array of myDATA invoice lines with income/expensesClassification" },
    invoiceSummary: { type: "object", description: "myDATA invoiceSummary totals" },
    xml: { type: "string", description: "alternative to the JSON fields: the myDATA <InvoicesDoc> XML (one invoice) as a string, max 100,000 chars" },
  },
  required: [],
  exampleQuery: { xml: SAMPLE_XML },
  outputSchema: {
    type: "object",
    properties: {
      pass: { type: "boolean" },
      invoice_type: { type: ["string", "null"] },
      lines: { type: "integer" },
      errors: { type: "array", items: { type: "object", properties: { rule: { type: "string" }, aade_code: { type: "integer" }, path: { type: "string" }, got: {}, allowed: { type: "array" }, message: { type: "string" }, source: { type: "string" }, aade_doc_version: { type: "string" } } } },
      warnings: { type: "array" },
      checks: { type: "array", items: { type: "string" } },
      aade_doc_version: { type: "string" },
      source: { type: "object" },
      method: { type: "string" },
      input_format: { type: "string" },
      disclaimer: { type: "string" },
      checked_at: { type: "string" },
    },
    required: ["pass", "errors", "warnings", "aade_doc_version", "disclaimer"],
  },
  get outputExample() { return { ...precheck(SAMPLE_INVOICE), input_format: "json", checked_at: "2026-12-16T20:00:00.000Z" }; },
  validate(q) {
    const n = normalizeInput(q);
    if (!n.ok) return { ok: false, error: n.error, hint: (n.hint ? n.hint + " | " : "") + DISCLAIMER };
    return n;
  },
  async run(q) {
    // run() normalizes raw input itself so both the router path (validate ->
    // normalized {invoice, input_format}) and direct run(exampleQuery) work;
    // never throws: invalid input returns a structured failing verdict.
    const n = normalizeInput(q && typeof q === "object" ? q : {});
    if (!n.ok) {
      return {
        ok: true,
        result: {
          pass: false, invoice_type: null, lines: 0,
          errors: [{ rule: "input", aade_code: 0, path: "$", got: "", allowed: [], message: n.error + (n.hint ? ": " + n.hint : ""), source: "input", aade_doc_version: AADE_DOC_VERSION }],
          warnings: [], checks: [], aade_doc_version: AADE_DOC_VERSION, source: AADE_SOURCE, method: "POST", input_format: "json", disclaimer: DISCLAIMER,
        },
      };
    }
    return { ok: true, result: { ...precheck(n.value.invoice), input_format: n.value.input_format, checked_at: new Date().toISOString() } };
  },
};

// Free preview: POST the same body as the paid call (or GET with no input = built-in sample).
// Same checks; result truncated (first 3 errors/warnings, no allowed[] lists), 30 per hour per IP.
const previewHits = new Map();
const PREVIEW_RATE = 30;
export async function servePreview(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  const base = { preview: true, charged: false, paid_endpoint: mydataPrecheckTool.path, disclaimer: DISCLAIMER };
  const ip = String((req.headers && (req.headers["x-forwarded-for"] || req.headers["x-real-ip"])) || "local").split(",")[0].trim();
  const now = Date.now(), list = (previewHits.get(ip) || []).filter((x) => now - x < 3600e3);
  if (list.length >= PREVIEW_RATE) return res.status(429).json({ ...base, error: "preview_limit", limit: PREVIEW_RATE + " previews per hour per IP" });
  list.push(now); previewHits.set(ip, list);
  let body = req.method === "POST" ? req.body : null;
  if (typeof body === "string") { try { body = body.trim() ? JSON.parse(body) : null; } catch { return res.status(400).json({ ...base, error: "invalid_json", hint: "POST a JSON object" }); } }
  const sample = body === null || body === undefined || (isObj(body) && !Object.keys(body).length);
  const n = sample ? { ok: true, value: { invoice: SAMPLE_INVOICE, input_format: "json" } } : normalizeInput(body);
  if (!n.ok) return res.status(400).json({ ...base, error: n.error, hint: n.hint, would_charge: false });
  const r = precheck(n.value.invoice);
  const slim = (e) => ({ rule: e.rule, ...(e.aade_code !== undefined ? { aade_code: e.aade_code } : {}), path: e.path, message: e.message });
  return res.status(200).json({
    ...base,
    sample_invoice_used: sample,
    would_charge: true,
    decision: "paid call would settle $0.01",
    result: { pass: r.pass, invoice_type: r.invoice_type, lines: r.lines, error_count: r.errors.length, warning_count: r.warnings.length, errors: r.errors.slice(0, 3).map(slim), warnings: r.warnings.slice(0, 3).map(slim), aade_doc_version: r.aade_doc_version, input_format: n.value.input_format },
    full_report: "POST " + mydataPrecheckTool.path + " (all errors with got/allowed values; $0.01 via x402 or MPP)",
  });
}
