// Resolve an npm runtime dependency tree from the public registry and classify licenses.
const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]{0,213}$/;
const UA = "SipitenoNpmLicenseAudit/1.0 (+https://sipiteno.com)";
const MAX_PACKAGES = 150;

const PERMISSIVE = /^(mit|isc|bsd(-2-clause|-3-clause)?|apache(-2\.0)?|unlicense|0bsd|cc0(-1\.0)?|wtfpl|zlib|python-2\.0|artistic-2\.0)$/i;
const WEAK = /^(lgpl(-2\.0|-2\.1|-3\.0)?(-only|-or-later)?|mpl(-2\.0)?|epl(-1\.0|-2\.0)?|cddl(-1\.0|-1\.1)?|cpl(-1\.0)?)$/i;
const STRONG = /^(gpl(-2\.0|-3\.0)?(-only|-or-later)?|gplv2|gplv3)$/i;
const NETWORK = /^(agpl(-3\.0)?(-only|-or-later)?|agplv3|sspl(-1\.0)?)$/i;
const PROPRIETARY = /^(unlicensed|proprietary|commercial|see license.*)$/i;

export function parsePackageSpec(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  let name = s, version = null;
  if (s.startsWith("@")) {
    const at = s.indexOf("@", 1);
    if (at !== -1) { name = s.slice(0, at); version = s.slice(at + 1) || null; }
  } else if (s.includes("@")) {
    const at = s.lastIndexOf("@");
    name = s.slice(0, at); version = s.slice(at + 1) || null;
  }
  name = name.toLowerCase();
  if (!NPM_NAME.test(name)) return null;
  return { name, version };
}

export function classifyLicense(raw) {
  const s = String(raw || "").replace(/[()]/g, "").trim();
  if (!s) return "unknown";
  const parts = s.split(/\s+(?:OR|AND|\/)\s+/i).map((p) => p.trim()).filter(Boolean);
  const cats = parts.map((p) => {
    if (NETWORK.test(p)) return "network_copyleft";
    if (STRONG.test(p)) return "strong_copyleft";
    if (WEAK.test(p)) return "weak_copyleft";
    if (PERMISSIVE.test(p)) return "permissive";
    if (PROPRIETARY.test(p)) return "proprietary";
    return "unknown";
  });
  const rank = ["network_copyleft", "strong_copyleft", "weak_copyleft", "proprietary", "unknown", "permissive"];
  cats.sort((a, b) => rank.indexOf(a) - rank.indexOf(b));
  return cats[0] || "unknown";
}

function licenseOf(ver) {
  if (!ver) return null;
  if (typeof ver.license === "string") return ver.license;
  if (ver.license && ver.license.type) return ver.license.type;
  if (Array.isArray(ver.licenses) && ver.licenses[0]) return ver.licenses[0].type || ver.licenses[0];
  return null;
}

function pickVersion(packument, wanted) {
  const versions = packument.versions || {};
  if (wanted && versions[wanted]) return wanted;
  if (wanted && packument["dist-tags"] && packument["dist-tags"][wanted]) return packument["dist-tags"][wanted];
  const latest = packument["dist-tags"] && packument["dist-tags"].latest;
  if (!wanted) return latest;
  const keys = Object.keys(versions);
  if (wanted.startsWith("^") || wanted.startsWith("~") || wanted === "*" || wanted === "latest") return latest;
  const exact = keys.find((k) => k === wanted);
  return exact || latest;
}

function allowed(category, policy) {
  if (policy === "allow-copyleft") return category !== "proprietary";
  if (policy === "no-strong-copyleft") return category === "permissive" || category === "weak_copyleft";
  return category === "permissive";
}

async function getJson(fetchImpl, url) {
  const r = await fetchImpl(url, { headers: { Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(10000) });
  if (r.status === 404) return { status: 404, data: null };
  if (!r.ok) throw new Error("registry_http_" + r.status);
  return { status: r.status, data: await r.json() };
}

export const npmLicenseAuditTool = {
  slug: "npm-license-audit",
  path: "/api/x402/npm-license-audit",
  priceAtomic: 30000,
  priceLabel: "0.03",
  serviceName: "Sipiteno npm License Audit",
  tags: ["npm", "license", "copyleft", "compliance", "dependencies", "sbom"],
  description:
    "Resolve the runtime dependency tree of an npm package from registry.npmjs.org (up to 150 packages, no install), classify each license (permissive, weak_copyleft, strong_copyleft, network_copyleft, proprietary, unknown), apply the requested policy (default permissive), and return verdict, violations with dependency paths, category counts, and deprecated packages. $0.03 USDC. Not charged when the package is not found or the registry is unavailable.",
  params: {
    package: { description: "npm package name, optionally with @version, e.g. lodash or lodash@4.17.21" },
    policy: { description: "permissive | no-strong-copyleft | allow-copyleft", enum: ["permissive", "no-strong-copyleft", "allow-copyleft"] },
  },
  required: ["package"],
  exampleQuery: { package: "lodash", policy: "permissive" },
  outputSchema: {
    type: "object",
    properties: {
      package: { type: "string" },
      verdict: { type: "string" },
      violations: { type: "array" },
      counts: { type: "object" },
    },
    required: ["package", "verdict", "violations", "counts"],
  },
  outputExample: {
    package: "lodash",
    version: "4.17.21",
    policy: "permissive",
    verdict: "pass",
    packages_resolved: 1,
    violations: [],
    counts: { permissive: 1, weak_copyleft: 0, strong_copyleft: 0, network_copyleft: 0, proprietary: 0, unknown: 0 },
    deprecated: [],
  },
  validate(q) {
    const spec = parsePackageSpec(q.package);
    if (!spec) return { ok: false, error: "invalid_package", hint: "package=lodash or package=lodash@4.17.21" };
    const policy = String(q.policy || "permissive").trim() || "permissive";
    if (!["permissive", "no-strong-copyleft", "allow-copyleft"].includes(policy)) {
      return { ok: false, error: "invalid_policy", hint: "policy=permissive|no-strong-copyleft|allow-copyleft" };
    }
    return { ok: true, value: { ...spec, policy } };
  },
  async run({ name, version, policy }, { fetch: fetchImpl }) {
    const resolved = [];
    const deprecated = [];
    const seen = new Set();
    const queue = [{ name, version, path: [name] }];
    try {
      while (queue.length && resolved.length < MAX_PACKAGES) {
        const cur = queue.shift();
        const key = cur.name + "@" + (cur.version || "latest");
        if (seen.has(cur.name)) continue;
        seen.add(cur.name);
        const url = "https://registry.npmjs.org/" + cur.name.replace("/", "%2F");
        const pack = await getJson(fetchImpl, url);
        if (pack.status === 404) {
          if (resolved.length === 0) return { ok: false, status: 404, error: "package_not_found", note: "package not found on the npm registry, so no payment was taken" };
          resolved.push({ name: cur.name, version: cur.version, license: null, category: "unknown", path: cur.path, missing: true });
          continue;
        }
        const ver = pickVersion(pack.data, cur.version);
        const meta = (pack.data.versions || {})[ver] || {};
        const license = licenseOf(meta) || licenseOf(pack.data);
        const category = classifyLicense(license);
        if (meta.deprecated) deprecated.push({ name: cur.name, version: ver, reason: String(meta.deprecated).slice(0, 160) });
        resolved.push({ name: cur.name, version: ver, license: license || null, category, path: cur.path });
        const deps = meta.dependencies || {};
        for (const [dep, range] of Object.entries(deps)) {
          if (resolved.length + queue.length >= MAX_PACKAGES) break;
          queue.push({ name: dep.toLowerCase(), version: String(range), path: [...cur.path, dep.toLowerCase()] });
        }
      }
    } catch (e) {
      return { ok: false, status: 424, error: "registry_unavailable", note: "the npm registry could not be reached, so no payment was taken", details: String(e.message || e).slice(0, 100) };
    }
    const counts = { permissive: 0, weak_copyleft: 0, strong_copyleft: 0, network_copyleft: 0, proprietary: 0, unknown: 0 };
    const violations = [];
    for (const p of resolved) {
      counts[p.category] = (counts[p.category] || 0) + 1;
      if (!allowed(p.category, policy)) violations.push({ name: p.name, version: p.version, license: p.license, category: p.category, path: p.path });
    }
    const verdict = violations.length ? "fail" : "pass";
    return {
      ok: true,
      result: {
        package: name,
        version: resolved[0] ? resolved[0].version : version,
        policy,
        verdict,
        packages_resolved: resolved.length,
        truncated: resolved.length >= MAX_PACKAGES,
        violations,
        counts,
        deprecated,
        packages: resolved,
        checked_at: new Date().toISOString(),
        source: "https://registry.npmjs.org",
      },
    };
  },
};
