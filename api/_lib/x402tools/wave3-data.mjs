// Compact Wave 3 registry snapshots. Loaded per shard so a Vercel cold start
// never inflates the full IRS FFI or revocation files into the function bundle.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../data");

export function dataPath(...parts) {
  return path.join(ROOT, ...parts);
}

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function readGzipJson(file) {
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8"));
}

export function readGzipText(file) {
  return zlib.gunzipSync(fs.readFileSync(file)).toString("utf8");
}

let micCache = null;
export function loadMicSnapshot(deps = {}) {
  if (Object.prototype.hasOwnProperty.call(deps, "micSnapshot")) return deps.micSnapshot;
  if (!micCache) micCache = readJson(dataPath("iso10383-mic.json"));
  return micCache;
}

const ffiShardCache = new Map();
export function loadFfiMeta(deps = {}) {
  if (Object.prototype.hasOwnProperty.call(deps, "ffiMeta")) return deps.ffiMeta;
  return readJson(dataPath("fatca-ffi", "meta.json"));
}

export function loadFfiShard(prefix, deps = {}) {
  if (Object.prototype.hasOwnProperty.call(deps, "ffiShard")) return deps.ffiShard;
  const key = String(prefix || "").toUpperCase();
  if (ffiShardCache.has(key)) return ffiShardCache.get(key);
  const file = dataPath("fatca-ffi", key + ".json.gz");
  if (!fs.existsSync(file)) {
    ffiShardCache.set(key, {});
    return {};
  }
  const shard = readGzipJson(file);
  ffiShardCache.set(key, shard);
  return shard;
}

const revShardCache = new Map();
export function loadRevocationMeta(deps = {}) {
  if (Object.prototype.hasOwnProperty.call(deps, "revocationMeta")) return deps.revocationMeta;
  const file = dataPath("irs-eo", "revocation-meta.json");
  if (!fs.existsSync(file)) return null;
  return readJson(file);
}

export function einIsRevoked(ein, deps = {}) {
  if (typeof deps.revokedLookup === "function") return deps.revokedLookup(ein);
  const prefix = String(ein).slice(0, 2);
  if (!revShardCache.has(prefix)) {
    const file = dataPath("irs-eo", "revoked-" + prefix + ".txt.gz");
    if (!fs.existsSync(file)) {
      revShardCache.set(prefix, new Set());
    } else {
      const set = new Set(readGzipText(file).split(/\n/).map((s) => s.trim()).filter(Boolean));
      revShardCache.set(prefix, set);
    }
  }
  return revShardCache.get(prefix).has(String(ein));
}
