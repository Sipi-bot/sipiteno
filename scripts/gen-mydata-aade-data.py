#!/usr/bin/env python3
"""Generate api/_lib/x402tools/mydata-aade-data.mjs from the AADE myDATA v2.0.2 files.

Usage: python3 scripts/gen-mydata-aade-data.py <dir-with-AADE-files> [out.mjs]
The directory must contain, downloaded unchanged from
https://www.aade.gr/en/mydata/technical-specifications-versions-mydata (files dated Sep 2026):
  syndiasmoi_xaraktirismwn_v2.0.2_0.xlsx, v2.0.2XSDs_0.zip, myDATA API Documentation v2.0.2_official_erp_1.pdf
Values and Greek notes are copied verbatim. Source of the information: ΑΑΔΕ. Needs openpyxl.
"""
import hashlib, io, json, re, sys, zipfile
import xml.etree.ElementTree as ET
import openpyxl

SRC = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else "api/_lib/x402tools/mydata-aade-data.mjs"
XLSX = SRC + "/syndiasmoi_xaraktirismwn_v2.0.2_0.xlsx"
ZIP = SRC + "/v2.0.2XSDs_0.zip"
PDF = SRC + "/myDATA API Documentation v2.0.2_official_erp_1.pdf"
X = "{http://www.w3.org/2001/XMLSchema}"
CAT = re.compile(r"^(category\d_\d+|category3)$")

def txt(v):
    return None if v is None or str(v).strip() == "" else str(v)

def is_header(s):
    return bool(re.match(r"^(Ε|E)Λ", s)) or "ΧΑΡΑΚΤΗΡΙΣΜΟΙ" in s or "ΤΙΜ" in s or "ΧΑΡΑΚΤ" in s

sheets = {}
wb = openpyxl.load_workbook(XLSX, data_only=True)
for ws in wb.worksheets:
    title, notes, sides, cur = [], [], {"income": [], "expenses": []}, {"income": None, "expenses": None}
    for i, row in enumerate(ws.iter_rows(min_row=1, values_only=True), start=1):
        row = list(row) + [None] * 6
        if i <= 3:
            title += [txt(v) for v in row if txt(v)]
            continue
        for side, cc, vc in (("income", 1, 2), ("expenses", 4, 5)):
            c, v = txt(row[cc]), txt(row[vc])
            if c and CAT.match(c.strip()):
                cur[side] = {"category": c.strip(), "values": []}
                sides[side].append(cur[side])
            elif c and not is_header(c):
                notes.append({"side": side, "text": c})
                cur[side] = None
            if v and cur[side] is not None:
                cur[side]["values"].append(v.strip() if re.match(r"^\s*E3_", v) else v)
            elif v and cur[side] is None and not is_header(v):
                notes.append({"side": side, "text": v})
        if txt(row[3]):
            notes.append({"side": "other", "text": txt(row[3])})
    sheets[ws.title] = {"title": " ".join(title), "income": sides["income"], "expenses": sides["expenses"], "notes": notes}

z = zipfile.ZipFile(ZIP)
def xsd(name):
    return ET.parse(io.BytesIO(z.read(name))).getroot()
s = xsd("SimpleTypes-v2.0.2.xsd")
enums, facets = {}, {}
for st in s.findall(X + "simpleType"):
    r = st.find(X + "restriction")
    en = [e.get("value") for e in r.iter(X + "enumeration")]
    if en:
        enums[st.get("name")] = en
    f = {c.tag.replace(X, ""): c.get("value") for c in r if not c.tag.endswith("enumeration")}
    if f:
        facets[st.get("name")] = {"base": r.get("base"), **f}
t = xsd("InvoicesDoc-v2.0.2.xsd")
elements = {}
for ct in t.findall(X + "complexType"):
    n = ct.get("name")
    if n in ("PartyType", "AddressType", "InvoiceHeaderType", "InvoiceRowType", "InvoiceSummaryType"):
        lst = []
        for e in ct.iter(X + "element"):
            item = {"name": e.get("name"), "minOccurs": e.get("minOccurs", "1"), "maxOccurs": e.get("maxOccurs", "1")}
            if e.get("type"):
                item["type"] = e.get("type")
            r = e.find(".//" + X + "restriction")
            if r is not None and not e.get("type"):
                item["type"] = r.get("base")
                item.update({c.tag.replace(X, ""): c.get("value") for c in r if not c.tag.endswith("enumeration")})
            lst.append(item)
        elements[n] = lst
    if n == "AadeBookInvoiceType":
        elements[n] = [{"name": e.get("name"), "minOccurs": e.get("minOccurs", "1"), "maxOccurs": e.get("maxOccurs", "1")}
                       for e in ct.find(X + "sequence") if e.tag == X + "element"]

sha = lambda f: hashlib.sha256(open(f, "rb").read()).hexdigest()
src = {"publisher": "ΑΑΔΕ (Independent Authority for Public Revenue, Greece)",
       "page": "https://www.aade.gr/en/mydata/technical-specifications-versions-mydata", "version": "2.0.2", "published": "2026-09",
       "files": {"api_doc": "https://www.aade.gr/sites/default/files/2026-09/myDATA%20API%20Documentation%20v2.0.2_official_erp_1.pdf",
                 "xsd_zip": "https://www.aade.gr/sites/default/files/2026-09/v2.0.2XSDs_0.zip",
                 "combinations_xlsx": "https://www.aade.gr/sites/default/files/2026-09/syndiasmoi_xaraktirismwn_v2.0.2_0.xlsx"},
       "sha256": {"v2.0.2XSDs_0.zip": sha(ZIP), "syndiasmoi_xaraktirismwn_v2.0.2_0.xlsx": sha(XLSX), "api_doc_pdf": sha(PDF)},
       "retrieved": "2026-12-16"}
HDR = """// AADE myDATA v2.0.2 reference data, transcribed unchanged (values and Greek notes verbatim)
// from files published by ΑΑΔΕ (Independent Authority for Public Revenue, Greece):
//   - Classification combinations: syndiasmoi_xaraktirismwn_v2.0.2_0.xlsx (one sheet per invoice type)
//   - XSD v2.0.2 (v2.0.2XSDs_0.zip): enumerations, facets and element lists used by the precheck
// Source: https://www.aade.gr/en/mydata/technical-specifications-versions-mydata (files dated Sep 2026).
// Source of the information: ΑΑΔΕ. Reproduced faithfully per clause 6 of the AADE website terms of use.
// GENERATED by scripts/gen-mydata-aade-data.py from the AADE files (sha256 in AADE_SOURCE). Do not edit by hand.
// No code or tables from third-party libraries are included.
"""
out = HDR + "export const AADE_SOURCE = " + json.dumps(src, ensure_ascii=False, indent=1) + ";\n"
out += "export const AADE_XSD = " + json.dumps({"enums": enums, "facets": facets, "elements": elements}, ensure_ascii=False) + ";\n"
out += "export const AADE_COMBINATIONS = " + json.dumps(sheets, ensure_ascii=False) + ";\n"
open(OUT, "w", encoding="utf-8").write(out)
print("wrote", OUT, len(out), "chars,", len(sheets), "sheets")
