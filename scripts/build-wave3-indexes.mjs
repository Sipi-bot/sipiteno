#!/usr/bin/env node
// Build compact Wave 3 registry snapshots from authoritative source files.
// Usage:
//   node scripts/build-wave3-indexes.mjs --mic /tmp/wave3-data/mic.csv --ffi /tmp/wave3-data/FFIListFull.csv --revocation /tmp/wave3-data/rev.txt
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { parseCsv } from "../api/_lib/x402tools/sanctions-screen.mjs";

function arg(name, fallback = "") {
  const i = process.argv.indexOf("--" + name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const MIC_SRC = arg("mic", "/tmp/wave3-data/mic.csv");
const FFI_SRC = arg("ffi", "/tmp/wave3-data/FFIListFull.csv");
const REV_SRC = arg("revocation", "/tmp/wave3-data/rev.txt");
const OUT = path.resolve("api/_lib/data");

function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(obj));
}

function buildMic() {
  const text = fs.readFileSync(MIC_SRC, "utf8");
  const rows = parseCsv(text);
  const header = rows[0].map((h) => h.replace(/^\uFEFF/, "").trim());
  const idx = Object.fromEntries(header.map((h, i) => [h, i]));
  const need = ["MIC", "OPERATING MIC", "MARKET NAME-INSTITUTION DESCRIPTION", "LEI", "ISO COUNTRY CODE (ISO 3166)", "STATUS"];
  for (const k of need) if (idx[k] === undefined) throw new Error("MIC CSV missing column " + k);
  const records = {};
  for (const row of rows.slice(1)) {
    const mic = String(row[idx.MIC] || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(mic)) continue;
    records[mic] = {
      mic,
      operating_mic: String(row[idx["OPERATING MIC"]] || "").trim().toUpperCase() || mic,
      type: String(row[idx["OPRT/SGMT"]] || "").trim() || null,
      market_name: String(row[idx["MARKET NAME-INSTITUTION DESCRIPTION"]] || "").trim() || null,
      legal_entity_name: String(row[idx["LEGAL ENTITY NAME"]] || "").trim() || null,
      lei: String(row[idx.LEI] || "").trim() || null,
      country: String(row[idx["ISO COUNTRY CODE (ISO 3166)"]] || "").trim() || null,
      city: String(row[idx.CITY] || "").trim() || null,
      status: String(row[idx.STATUS] || "").trim() || null,
      last_update: String(row[idx["LAST UPDATE DATE"]] || "").trim() || null,
      expiry: String(row[idx["EXPIRY DATE"]] || "").trim() || null,
    };
  }
  const snapshot = {
    source: "ISO 10383 MIC list, SWIFT as Registration Authority",
    source_url: "https://www.iso20022.org/market-identifier-codes",
    csv_url: "https://www.iso20022.org/sites/default/files/ISO10383_MIC/ISO10383_MIC.csv",
    snapshot_date: "2026-12-14",
    row_count: Object.keys(records).length,
    records,
  };
  writeJson(path.join(OUT, "iso10383-mic.json"), snapshot);
  console.log("MIC records", snapshot.row_count, "bytes", fs.statSync(path.join(OUT, "iso10383-mic.json")).size);
}

function parseFfiLine(line) {
  const rows = parseCsv(line);
  return rows[0] || [];
}

function buildFfi() {
  const dir = path.join(OUT, "fatca-ffi");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const shards = new Map();
  const text = fs.readFileSync(FFI_SRC, "utf8");
  const lines = text.split(/\r?\n/);
  let count = 0;
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const cols = parseFfiLine(line);
    const giin = String(cols[0] || "").trim().toUpperCase();
    if (!giin) continue;
    const prefix = giin.slice(0, 2);
    if (!shards.has(prefix)) shards.set(prefix, {});
    shards.get(prefix)[giin] = [String(cols[1] || "").trim(), String(cols[2] || "").trim()];
    count += 1;
  }
  let bytes = 0;
  for (const [prefix, recs] of shards) {
    const buf = zlib.gzipSync(Buffer.from(JSON.stringify(recs)));
    fs.writeFileSync(path.join(dir, prefix + ".json.gz"), buf);
    bytes += buf.length;
  }
  const meta = {
    source: "IRS FATCA Foreign Financial Institution (FFI) List",
    source_url: "https://www.irs.gov/businesses/corporations/fatca-foreign-financial-institution-list-search-and-download-tool",
    csv_url: "https://apps.irs.gov/app/fatcaFfiList/data/FFIListFull.csv",
    snapshot_date: "2026-12-18",
    columns: ["GIIN", "FINm", "CountryNm"],
    row_count: count,
    shard_count: shards.size,
    shard_key: "first two GIIN characters",
  };
  writeJson(path.join(dir, "meta.json"), meta);
  console.log("FFI rows", count, "shards", shards.size, "gz bytes", bytes);
}

function buildRevocation() {
  const text = fs.readFileSync(REV_SRC, "utf8");
  const shards = new Map();
  for (const line of text.split(/\r?\n/)) {
    const ein = String(line.split("|")[0] || "").replace(/\D/g, "");
    if (ein.length !== 9) continue;
    const prefix = ein.slice(0, 2);
    if (!shards.has(prefix)) shards.set(prefix, new Set());
    shards.get(prefix).add(ein);
  }
  const dir = path.join(OUT, "irs-eo");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  let count = 0;
  let bytes = 0;
  for (const [prefix, set] of shards) {
    const rows = [...set].sort();
    count += rows.length;
    const buf = zlib.gzipSync(Buffer.from(rows.join("\n") + "\n"));
    fs.writeFileSync(path.join(dir, "revoked-" + prefix + ".txt.gz"), buf);
    bytes += buf.length;
  }
  writeJson(path.join(dir, "revocation-meta.json"), {
    source: "IRS Automatic Revocation of Exemption List",
    source_url: "https://apps.irs.gov/pub/epostcard/data-download-revocation.zip",
    snapshot_date: "2026-12-08",
    row_count: count,
    shard_count: shards.size,
    shard_key: "first two EIN digits",
  });
  console.log("revoked EINs", count, "shards", shards.size, "gz bytes", bytes);
}

if (!fs.existsSync(MIC_SRC)) throw new Error("missing MIC CSV " + MIC_SRC);
if (!fs.existsSync(FFI_SRC)) throw new Error("missing FFI CSV " + FFI_SRC);
buildMic();
buildFfi();
if (fs.existsSync(REV_SRC)) buildRevocation();
else console.log("skip revocation; extract the IRS zip to", REV_SRC);
