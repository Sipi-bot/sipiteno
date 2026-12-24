// pypi-license-audit ($0.03 proposed): FOSSA / Snyk-style license compliance check of a PyPI package dependency tree.
// Resolves runtime dependencies from requires_dist in the public PyPI JSON API (no install, no code execution),
// classifies each license (SPDX expression, license field, License classifiers) and applies a policy.
import { UA } from "./clones-shared.mjs";

export const DISCLAIMER = "License identifiers as published in PyPI metadata (SPDX expression, license field or classifiers); not legal advice. Review flagged packages before distribution.";
const MAX_PACKAGES = 120;
const CONCURRENCY = 6;

const PERMISSIVE = new Set(["MIT", "MIT-CMU", "ISC", "BSD", "BSD-2-CLAUSE", "BSD-3-CLAUSE", "APACHE", "APACHE-2.0", "APACHE-2", "APACHE SOFTWARE LICENSE", "0BSD", "CC0-1.0", "UNLICENSE", "WTFPL", "ZLIB", "PSF", "PSF-2.0", "PYTHON-2.0", "PYTHON SOFTWARE FOUNDATION LICENSE", "BSL-1.0", "MIT-0", "HPND", "NCSA", "CNRI-PYTHON", "ZPL-2.1"]);
const WEAK = new Set(["LGPL", "LGPL-2.0", "LGPL-2.1", "LGPL-3.0", "LGPL-2.1-ONLY", "LGPL-2.1-OR-LATER", "LGPL-3.0-ONLY", "LGPL-3.0-OR-LATER", "MPL", "MPL-1.1", "MPL-2.0", "EPL-1.0", "EPL-2.0", "CDDL-1.0", "CDDL-1.1", "GNU LESSER GENERAL PUBLIC LICENSE (LGPL)", "MOZILLA PUBLIC LICENSE 2.0 (MPL 2.0)"]);
const STRONG = new Set(["GPL", "GPL-1.0", "GPL-2.0", "GPL-3.0", "GPL-2.0-ONLY", "GPL-2.0-OR-LATER", "GPL-3.0-ONLY", "GPL-3.0-OR-LATER", "GNU GENERAL PUBLIC LICENSE (GPL)", "GNU GENERAL PUBLIC LICENSE V2 (GPLV2)", "GNU GENERAL PUBLIC LICENSE V3 (GPLV3)", "GNU GENERAL PUBLIC LICENSE V2 OR LATER (GPLV2+)"]);
const NETWORK = new Set(["AGPL", "AGPL-1.0", "AGPL-3.0", "AGPL-3.0-ONLY", "AGPL-3.0-OR-LATER", "SSPL-1.0", "EUPL-1.2", "GNU AFFERO GENERAL PUBLIC LICENSE V3"]);
const RANK = { permissive: 0, "weak-copyleft": 1, "strong-copyleft": 2, "network-copyleft": 3, proprietary: 4, unknown: 5 };

export function classifyLicense(raw) {
  if (raw == null) return { license: null, category: "unknown" };
  let s = String(raw).trim();
  if (!s || /^(unknown|none|n\/a|see licen[cs]e.*)$/i.test(s)) return { license: s || null, category: "unknown" };
  if (/^unlicensed$|proprietary|commercial/i.test(s)) return { license: s, category: "proprietary" };
  const catOf = (id) => {
    let u = id.trim().toUpperCase().replace(/\+$/, "-OR-LATER").replace(/^LICENSE\s*::\s*(OSI APPROVED\s*::\s*)?/, "");
    if (PERMISSIVE.has(u)) return "permissive";
    if (WEAK.has(u)) return "weak-copyleft";
    if (NETWORK.has(u)) return "network-copyleft";
    if (STRONG.has(u)) return "strong-copyleft";
    if (/AFFERO|\bAGPL/.test(u)) return "network-copyleft";
    if (/LESSER|\bLGPL|MOZILLA|\bMPL/.test(u)) return "weak-copyleft";
    if (/GENERAL PUBLIC LICENSE|\bGPL/.test(u)) return "strong-copyleft";
    if (/\bMIT\b|\bBSD\b|APACHE|\bISC\b|PYTHON SOFTWARE FOUNDATION|\bPSF\b|ZLIB|UNLICENSE/.test(u)) return "permissive";
    if (/NONCOMMERCIAL|CC-BY-NC/.test(u)) return "proprietary";
    return "unknown";
  };
  if (s.length > 200) {
    // Full license text pasted into the license field: detect by title line.
    return { license: s.slice(0, 60).replace(/\s+/g, " ") + "...", category: catOf(s.slice(0, 400)) };
  }
  const expr = s.replace(/[()]/g, " ");
  const choices = expr.split(/\s+OR\s+/i).map((x) => x.trim()).filter(Boolean).map((part) => {
    const ands = part.split(/\s+AND\s+/i).map((x) => x.trim()).filter(Boolean).map(catOf);
    return ands.sort((a, b) => RANK[b] - RANK[a])[0] || "unknown";
  });
  // "MIT License" style free text with OR? handled by catOf synonyms.
  return { license: s, category: choices.sort((a, b) => RANK[a] - RANK[b])[0] || "unknown" };
}

export function licenseOfInfo(info) {
  if (info.license_expression) return { raw: info.license_expression, source: "license_expression" };
  const cls = (info.classifiers || []).filter((c) => /^License ::/i.test(c) && !/:: OSI Approved$/i.test(c));
  if (info.license && String(info.license).trim() && String(info.license).trim().length <= 200) return { raw: info.license, source: "license" };
  if (cls.length) return { raw: cls.map((c) => c.split("::").pop().trim()).join(" OR "), source: "classifier" };
  if (info.license && String(info.license).trim()) return { raw: info.license, source: "license_text" };
  return { raw: null, source: null };
}

export const normalizeName = (n) => String(n).toLowerCase().replace(/[-_.]+/g, "-");
const NAME_RE = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,198}[A-Za-z0-9])?$/;
const VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9.!+_-]{0,60}$/;
const POLICIES = {
  permissive: new Set(["permissive"]),
  "no-strong-copyleft": new Set(["permissive", "weak-copyleft"]),
  "allow-copyleft": new Set(["permissive", "weak-copyleft", "strong-copyleft", "network-copyleft"]),
};

export function validateQuery(q = {}) {
  const pkg = String(q.package ?? "").trim();
  if (!pkg) return { ok: false, error: "missing_package", hint: "Provide ?package=requests" };
  if (!NAME_RE.test(pkg)) return { ok: false, error: "invalid_package", hint: "package must be a valid PyPI project name" };
  const version = String(q.version ?? "latest").trim();
  if (version !== "latest" && !VERSION_RE.test(version)) return { ok: false, error: "invalid_version", hint: "version must be an exact release like 2.31.0, or latest" };
  const depth = q.depth === undefined || q.depth === "" ? "runtime" : String(q.depth).toLowerCase();
  if (!["direct", "runtime"].includes(depth)) return { ok: false, error: "invalid_depth", hint: "depth must be direct or runtime" };
  const policy = q.policy === undefined || q.policy === "" ? "no-strong-copyleft" : String(q.policy).toLowerCase();
  if (!POLICIES[policy]) return { ok: false, error: "invalid_policy", hint: "policy must be permissive, no-strong-copyleft or allow-copyleft" };
  const py = q.python_version === undefined || q.python_version === "" ? "3.12" : String(q.python_version);
  if (!/^3\.\d{1,2}$/.test(py)) return { ok: false, error: "invalid_python_version", hint: "python_version like 3.12" };
  return { ok: true, value: { package: normalizeName(pkg), version, depth, policy, python_version: py } };
}

// Parse one PEP 508 requires_dist entry. Returns null for extras-only dependencies.
export function parseRequirement(req) {
  const s = String(req).trim();
  const m = s.match(/^([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[[^\]]*\])?\s*(.*)$/);
  if (!m) return null;
  let rest = m[2];
  let marker = "";
  const semi = rest.indexOf(";");
  if (semi >= 0) { marker = rest.slice(semi + 1).trim(); rest = rest.slice(0, semi); }
  if (/\bextra\s*==/.test(marker)) return null;
  rest = rest.trim().replace(/^\(|\)$/g, "");
  return { name: normalizeName(m[1]), spec: rest.trim(), marker };
}

function cmpVer(a, b) {
  const pa = String(a).split(/[.+]/).map((x) => (/^\d+$/.test(x) ? Number(x) : x));
  const pb = String(b).split(/[.+]/).map((x) => (/^\d+$/.test(x) ? Number(x) : x));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0, y = pb[i] ?? 0;
    if (x === y) continue;
    if (typeof x === "number" && typeof y === "number") return x - y;
    return String(x) < String(y) ? -1 : 1;
  }
  return 0;
}

// Evaluate environment markers for default install: python_version, sys_platform, platform_system, os_name, implementation_name.
export function markerApplies(marker, env) {
  if (!marker) return true;
  const evalAtom = (atom) => {
    const m = atom.trim().match(/^(python_version|python_full_version|sys_platform|platform_system|os_name|implementation_name|platform_machine|extra)\s*(==|!=|>=|<=|<|>|in|not in)\s*['"]([^'"]*)['"]$|^['"]([^'"]*)['"]\s*(==|!=|in|not in)\s*(python_version|sys_platform|platform_system|os_name|implementation_name)$/);
    if (!m) return true; // unknown marker: keep dependency (conservative for license risk)
    let key, op, val;
    if (m[1]) { key = m[1]; op = m[2]; val = m[3]; } else { val = m[4]; op = m[5]; key = m[6]; }
    if (key === "extra") return false;
    const actual = env[key];
    if (actual === undefined) return true;
    if (op === "==") return actual === val;
    if (op === "!=") return actual !== val;
    if (op === "in") return val.includes(actual);
    if (op === "not in") return !val.includes(actual);
    const c = key.includes("version") ? cmpVer(actual, val) : (actual < val ? -1 : actual > val ? 1 : 0);
    return op === ">=" ? c >= 0 : op === "<=" ? c <= 0 : op === "<" ? c < 0 : op === ">" ? c > 0 : true;
  };
  // OR of AND groups
  return marker.split(/\s+or\s+/i).some((group) => group.replace(/[()]/g, " ").split(/\s+and\s+/i).every(evalAtom));
}

async function pypi(name, version, deps) {
  const f = deps.fetch || fetch;
  const url = "https://pypi.org/pypi/" + encodeURIComponent(name) + (version && version !== "latest" ? "/" + encodeURIComponent(version) : "") + "/json";
  const r = await f(url, { headers: { Accept: "application/json", "User-Agent": UA } , signal: AbortSignal.timeout(9000) });
  if (r.status === 404) return { status: 404 };
  if (!r.ok) throw new Error("pypi_http_" + r.status);
  return { status: 200, json: await r.json() };
}

export async function runPypiLicenseAudit(val, deps = {}) {
  let root;
  try { root = await pypi(val.package, val.version, deps); } catch (e) { return { ok: false, status: 424, error: "pypi_unavailable", details: String(e.message || e).slice(0, 160), note: "PyPI unavailable; no payment was taken." }; }
  if (root.status === 404) return { ok: false, status: 404, error: "package_or_version_not_found", note: "Package or version not found on PyPI; no payment was taken." };
  const env = { python_version: val.python_version, python_full_version: val.python_version + ".0", sys_platform: "linux", platform_system: "Linux", os_name: "posix", implementation_name: "cpython" };
  const nodes = new Map();
  const unresolved = [];
  const skippedMarkers = [];
  let truncated = false, registryErrors = 0;
  const rootInfo = root.json.info;
  const rootKey = normalizeName(rootInfo.name) + "@" + rootInfo.version;
  nodes.set(rootKey, { name: normalizeName(rootInfo.name), version: rootInfo.version, depth: 0, path: [rootKey], info: rootInfo, yanked: Boolean(rootInfo.yanked) });
  if (val.depth === "runtime") {
    let frontier = [nodes.get(rootKey)];
    while (frontier.length) {
      const jobs = [];
      for (const f of frontier) {
        for (const req of f.info.requires_dist || []) {
          const p = parseRequirement(req);
          if (!p) continue;
          if (!markerApplies(p.marker, env)) { skippedMarkers.push({ requirement: req, from: f.name }); continue; }
          jobs.push({ p, parent: f });
        }
      }
      const next = [];
      let i = 0;
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, async () => {
        while (i < jobs.length) {
          const j = jobs[i++];
          if ([...nodes.values()].some((n) => n.name === j.p.name)) continue;
          if (nodes.size >= MAX_PACKAGES) { truncated = true; continue; }
          let res;
          try { res = await pypi(j.p.name, "latest", deps); } catch { registryErrors++; unresolved.push({ package: j.p.name, reason: "registry_error" }); continue; }
          if (res.status === 404) { unresolved.push({ package: j.p.name, reason: "not_found" }); continue; }
          const info = res.json.info;
          const key = j.p.name + "@" + info.version;
          if (nodes.has(key)) continue;
          const node = { name: j.p.name, version: info.version, depth: j.parent.depth + 1, path: [...j.parent.path, key], info, yanked: Boolean(info.yanked), spec: j.p.spec };
          nodes.set(key, node);
          next.push(node);
        }
      }));
      // de-dup next by name
      frontier = next.filter((n, idx) => next.findIndex((x) => x.name === n.name) === idx);
    }
  }
  if (registryErrors && nodes.size === 1 && val.depth === "runtime" && (rootInfo.requires_dist || []).length) return { ok: false, status: 424, error: "pypi_unavailable", note: "Could not resolve dependencies from PyPI; no payment was taken." };
  const allowed = POLICIES[val.policy];
  const packages = [...nodes.values()].map((n) => {
    const l = licenseOfInfo(n.info);
    const c = classifyLicense(l.raw);
    return { name: n.name, version: n.version, depth: n.depth, license: c.license, license_source: l.source, category: c.category, yanked: n.yanked, path: n.path, declared_spec: n.spec || null };
  });
  const violations = packages.filter((p) => !allowed.has(p.category)).map((p) => ({ name: p.name, version: p.version, license: p.license, category: p.category, path: p.path }));
  const by = {};
  for (const p of packages) by[p.category] = (by[p.category] || 0) + 1;
  const review = violations.some((v) => v.category === "unknown") && !violations.some((v) => v.category !== "unknown");
  const verdict = violations.some((v) => v.category !== "unknown") ? "fail" : (review || unresolved.length || truncated) ? "review" : "pass";
  return { ok: true, result: {
    package: normalizeName(rootInfo.name), version: rootInfo.version, depth: val.depth, policy: val.policy, python_version: val.python_version,
    verdict, packages_analyzed: packages.length, root_license: packages[0].license, root_license_category: packages[0].category, by_category: by,
    violations, unresolved, skipped_by_marker: skippedMarkers.slice(0, 50), truncated, packages,
    method: "PyPI JSON API requires_dist of the latest release of each dependency; extras excluded; markers evaluated for CPython on Linux",
    checked_at: new Date().toISOString(), disclaimer: DISCLAIMER,
  } };
}

export const pypiLicenseAuditTool = {
  slug: "pypi-license-audit",
  path: "/api/x402/pypi-license-audit",
  method: "GET",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno PyPI License Compliance Audit",
  tags: ["license", "compliance", "pypi", "python", "sbom", "dependencies", "coding-agents"],
  description: "pypi-license-audit: license check of a PyPI package runtime tree from requires_dist (extras excluded, up to 120 packages, nothing installed). Classifies each license and applies policy permissive, no-strong-copyleft or allow-copyleft. Returns verdict, violations with dependency paths and category counts. $0.03 USDC per call on Base/BSC or MPP. Not charged when the package is not found or PyPI is unavailable.",
  params: {
    package: { description: "PyPI project name, e.g. requests" },
    version: { description: "Exact release like 2.31.0, or latest (default)" },
    depth: { description: "direct (root package only) or runtime (full runtime dependency tree, default)", enum: ["direct", "runtime"] },
    policy: { description: "permissive, no-strong-copyleft (default) or allow-copyleft", enum: ["permissive", "no-strong-copyleft", "allow-copyleft"] },
    python_version: { description: "Python version used to evaluate dependency markers, default 3.12" },
  },
  required: ["package"],
  exampleInput: { package: "requests" },
  exampleQuery: { package: "requests" },
  outputSchema: {
    type: "object",
    properties: {
      package: { type: "string" },
      version: { type: "string" },
      verdict: { type: "string", enum: ["pass", "review", "fail"] },
      packages_analyzed: { type: "integer" },
      by_category: { type: "object" },
      violations: { type: "array" },
    },
    required: ["package", "verdict", "packages_analyzed", "violations"],
  },
  outputExample: { package: "requests", version: "2.32.3", verdict: "pass", packages_analyzed: 5, by_category: { permissive: 5 }, violations: [] },
  validate(q) { return validateQuery(q); },
  async run(q, deps = {}) { return runPypiLicenseAudit(q, deps); },
};
