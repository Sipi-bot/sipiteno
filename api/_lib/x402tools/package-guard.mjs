// Package Guard: should a coding agent install this npm / PyPI package?
// Sources (public, free): registry.npmjs.org, api.npmjs.org (downloads), pypi.org JSON API,
// pypistats.org (downloads), api.deps.dev (first publish date, npm), api.osv.dev (advisories incl. MAL- malware).
import POPULAR from "./popular-packages.mjs";
const UA = "SipitenoPackageGuard/1.0 (+https://sipiteno.com)";
const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]{0,213}$/;
const PYPI_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,198}[A-Za-z0-9])?$/;
const DAY = 86400000;

export function normName(eco, name) {
  return eco === "pypi" ? name.toLowerCase().replace(/[-_.]+/g, "-") : name.toLowerCase();
}

// Optimal string alignment distance with an early exit above `max`.
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}

// Nearest popular package name that is not this package (possible typosquat target).
export function nearestPopular(eco, name) {
  const list = eco === "pypi" ? POPULAR.pypi : POPULAR.npm;
  if (eco === "npm" && name.startsWith("@")) return { is_popular: false, skipped: "scoped_package" };
  const n = normName(eco, name);
  const maxDist = n.length >= 8 ? 2 : n.length >= 4 ? 1 : 0;
  const strip = (s) => s.replace(/[-_.]/g, "");
  let best = null;
  for (const p of list) {
    const pn = normName(eco, p);
    if (pn === normName(eco, name)) return { is_popular: true };
    let dist = maxDist > 0 ? editDistance(n, pn, maxDist) : 99;
    if (strip(n) === strip(pn)) dist = Math.min(dist, 1); // separator games: python-dateutil vs pythondateutil
    if (dist <= Math.max(maxDist, 1) && dist < 99 && (!best || dist < best.distance)) best = { name: p, distance: dist };
  }
  return best ? { is_popular: false, nearest: best } : { is_popular: false };
}

async function getJson(fetchImpl, url, init = {}) {
  const r = await fetchImpl(url, { ...init, headers: { Accept: "application/json", "User-Agent": UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(5000) });
  if (r.status === 404) return { status: 404, data: null };
  if (!r.ok) throw new Error("upstream_http_" + r.status);
  return { status: r.status, data: await r.json() };
}

async function osv(fetchImpl, eco, name, version) {
  try {
    const r = await fetchImpl("https://api.osv.dev/v1/query", {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": UA },
      body: JSON.stringify({ package: { name, ecosystem: eco === "pypi" ? "PyPI" : "npm" } }),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return { checked: false };
    const d = await r.json();
    const vulns = Array.isArray(d.vulns) ? d.vulns : [];
    const malware = vulns.filter((v) => String(v.id).startsWith("MAL-"));
    const affectsLatest = version
      ? vulns.filter((v) => (v.affected || []).some((a) => (a.versions || []).includes(version)))
      : [];
    return {
      checked: true,
      total_advisories: vulns.length,
      malware_advisories: malware.map((v) => ({ id: v.id, summary: String(v.summary || "").slice(0, 160) })),
      advisories_listing_latest_version: affectsLatest.slice(0, 10).map((v) => ({ id: v.id, summary: String(v.summary || "").slice(0, 160) })),
      more_than_page: Boolean(d.next_page_token),
    };
  } catch {
    return { checked: false };
  }
}

async function npmFacts(fetchImpl, name) {
  const enc = name.startsWith("@") ? "@" + encodeURIComponent(name.slice(1)) : encodeURIComponent(name);
  const latest = await getJson(fetchImpl, `https://registry.npmjs.org/${enc}/latest`);
  if (latest.status === 404) {
    // distinguish "never existed" from "exists but unpublished"
    const full = await getJson(fetchImpl, `https://registry.npmjs.org/${enc}`, { headers: { Accept: "application/vnd.npm.install-v1+json" } });
    if (full.status === 404) return { exists: false };
    return { exists: true, unpublished: true };
  }
  const L = latest.data || {};
  const [dl, deps] = await Promise.all([
    getJson(fetchImpl, `https://api.npmjs.org/downloads/point/last-week/${name}`).catch(() => ({ data: null })),
    getJson(fetchImpl, `https://api.deps.dev/v3/systems/npm/packages/${encodeURIComponent(name)}`).catch(() => ({ data: null })),
  ]);
  const versions = (deps.data && deps.data.versions) || [];
  const dates = versions.map((v) => v.publishedAt).filter(Boolean).sort();
  const scripts = L.scripts || {};
  return {
    exists: true,
    latest_version: L.version || null,
    description: String(L.description || "").slice(0, 200) || null,
    license: typeof L.license === "string" ? L.license : (L.license && L.license.type) || null,
    repository: typeof L.repository === "string" ? L.repository : (L.repository && L.repository.url) || null,
    deprecated: L.deprecated ? String(L.deprecated).slice(0, 200) : false,
    security_holding: /security holding package/i.test(L.description || "") || /-security$/.test(L.version || ""),
    install_scripts: ["preinstall", "install", "postinstall"].filter((k) => scripts[k]),
    maintainers: Array.isArray(L.maintainers) ? L.maintainers.length : null,
    first_published: dates[0] || null,
    latest_published: dates[dates.length - 1] || null,
    version_count: versions.length || null,
    weekly_downloads: dl.data && typeof dl.data.downloads === "number" ? dl.data.downloads : null,
  };
}

async function pypiFacts(fetchImpl, name) {
  const p = await getJson(fetchImpl, `https://pypi.org/pypi/${encodeURIComponent(name)}/json`);
  if (p.status === 404) return { exists: false };
  const info = p.data.info || {};
  const rel = p.data.releases || {};
  const uploads = Object.values(rel).flat().map((f) => f.upload_time_iso_8601 || f.upload_time).filter(Boolean).sort();
  const latestFiles = rel[info.version] || [];
  const dl = await getJson(fetchImpl, `https://pypistats.org/api/packages/${encodeURIComponent(normName("pypi", name))}/recent`).catch(() => ({ data: null }));
  return {
    exists: true,
    latest_version: info.version || null,
    description: String(info.summary || "").slice(0, 200) || null,
    license: String(info.license_expression || info.license || "").slice(0, 80) || null,
    repository: (info.project_urls && (info.project_urls.Source || info.project_urls.Repository || info.project_urls.Homepage)) || info.home_page || null,
    deprecated: latestFiles.length > 0 && latestFiles.every((f) => f.yanked) ? "latest release is yanked" : false,
    security_holding: false,
    install_scripts: [],
    has_only_sdist_latest: latestFiles.length > 0 && latestFiles.every((f) => f.packagetype === "sdist"),
    maintainers: null,
    first_published: uploads[0] || null,
    latest_published: uploads[uploads.length - 1] || null,
    version_count: Object.keys(rel).length || null,
    weekly_downloads: dl.data && dl.data.data && typeof dl.data.data.last_week === "number" ? dl.data.data.last_week : null,
  };
}

export function verdictFor(eco, name, f, adv, typo, now = Date.now()) {
  const reasons = [];
  if (!f.exists) {
    reasons.push("package_does_not_exist");
    if (typo.nearest) reasons.push(`did_you_mean:${typo.nearest.name}`);
    return { verdict: "block", reasons, summary: `No ${eco} package named "${name}" exists. If an AI suggested it, it was probably hallucinated; do not register or install a look-alike.` };
  }
  if (f.unpublished) {
    reasons.push("package_unpublished");
    return { verdict: "block", reasons, summary: `"${name}" was published once but has no installable version now.` };
  }
  if (f.security_holding) reasons.push("npm_security_holding_package");
  if (adv.checked && adv.malware_advisories.length) reasons.push("malware_advisory");
  const ageDays = f.first_published ? Math.floor((now - Date.parse(f.first_published)) / DAY) : null;
  const block = reasons.length > 0;
  if (f.deprecated) reasons.push("deprecated");
  if (ageDays != null && ageDays < 30) reasons.push("first_published_under_30_days_ago");
  if (f.weekly_downloads != null && f.weekly_downloads < 100) reasons.push("under_100_downloads_last_week");
  const widelyUsed = f.weekly_downloads != null && f.weekly_downloads >= 1000000;
  if (!typo.is_popular && typo.nearest && !widelyUsed) reasons.push(`name_close_to_popular_package:${typo.nearest.name}`);
  if (f.install_scripts && f.install_scripts.length) reasons.push("runs_install_scripts:" + f.install_scripts.join(","));
  if (adv.checked && adv.advisories_listing_latest_version.length) reasons.push("advisories_list_latest_version");
  const verdict = block ? "block" : reasons.length ? "review" : "install";
  const summary = verdict === "block"
    ? `Do not install "${name}": ${reasons.includes("malware_advisory") ? "an OSV malware advisory exists" : "npm replaced it with a security holding package"}.`
    : verdict === "review"
      ? `"${name}" exists but needs a human look: ${reasons.join(", ")}.`
      : `"${name}" exists, is established and has no known malware or advisories on the latest version.`;
  return { verdict, reasons, summary, age_days: ageDays };
}

export const packageGuardTool = {
  slug: "package-guard",
  path: "/api/x402/package-guard",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Package Guard",
  tags: ["npm", "pypi", "supply-chain", "coding-agents", "security", "slopsquatting"],
  description:
    "Call before a coding agent installs an npm or PyPI package. Says whether the package exists (catches hallucinated names), its age, weekly downloads, deprecation, install scripts, OSV advisories including MAL- malware reports, and the nearest popular name it may be imitating. Returns install, review or block with reasons. $0.005 USDC on Base. Not charged if the registry cannot be reached. Card plan: sipi_ key.",
  params: {
    ecosystem: { description: "npm or pypi", enum: ["npm", "pypi"] },
    name: { description: "Package name exactly as you would install it, e.g. express, @types/node, requests." },
  },
  required: ["ecosystem", "name"],
  exampleQuery: { ecosystem: "npm", name: "unused-imports" },
  outputSchema: {
    type: "object",
    properties: {
      ecosystem: { type: "string" },
      name: { type: "string" },
      verdict: { type: "string", enum: ["install", "review", "block"] },
      reasons: { type: "array", items: { type: "string" } },
      summary: { type: "string" },
      facts: { type: "object" },
      advisories: { type: "object" },
      lookalike: { type: "object" }, "checked_at": { "type": "string" }, "age_days": { "type": "number" }, "sources": { "type": "array" }, "note": { "type": "string" } },
    required: ["ecosystem", "name", "verdict", "reasons", "summary"],
  },
  outputExample: {
      "ecosystem": "npm",
      "name": "unused-imports",
      "checked_at": "2026-12-14T12:48:50.902Z",
      "verdict": "block",
      "reasons": [
        "npm_security_holding_package",
        "malware_advisory"
      ],
      "summary": "Do not install \"unused-imports\": an OSV malware advisory exists.",
      "age_days": 413,
      "facts": {
        "exists": true,
        "latest_version": "0.0.1-security",
        "description": "security holding package",
        "license": null,
        "repository": "npm/security-holder",
        "deprecated": false,
        "security_holding": true,
        "install_scripts": [],
        "maintainers": 0,
        "first_published": "2025-10-27T06:10:25Z",
        "latest_published": "2025-10-27T06:10:25Z",
        "version_count": 1,
        "weekly_downloads": 407
      },
      "advisories": {
        "checked": true,
        "total_advisories": 1,
        "malware_advisories": [
          {
            "id": "MAL-2025-48781",
            "summary": "Malicious code in unused-imports (npm)"
          }
        ],
        "advisories_listing_latest_version": [],
        "more_than_page": false
      },
      "lookalike": {
        "is_popular": false
      },
      "sources": [
        "registry",
        "downloads API",
        "api.osv.dev",
        "api.deps.dev"
      ],
      "note": "Signals, not a guarantee. A clean result does not prove a package is safe."
    },
  validate(q) {
    const eco = String(q.ecosystem || "").toLowerCase().trim();
    const name = String(q.name || "").trim();
    if (!["npm", "pypi"].includes(eco)) return { ok: false, error: "invalid_ecosystem", hint: "ecosystem=npm or ecosystem=pypi" };
    if (!name || (eco === "npm" ? !NPM_NAME.test(name.toLowerCase()) : !PYPI_NAME.test(name))) return { ok: false, error: "invalid_package_name" };
    return { ok: true, value: { eco, name: eco === "npm" ? name.toLowerCase() : name } };
  },
  async run({ eco, name }, { fetch: fetchImpl }) {
    let facts;
    try {
      facts = eco === "npm" ? await npmFacts(fetchImpl, name) : await pypiFacts(fetchImpl, name);
    } catch (e) {
      return { ok: false, status: 502, error: "registry_unreachable", note: "the package registry did not answer, so no payment was taken", details: String((e && e.message) || e).slice(0, 120) };
    }
    const adv = facts.exists ? await osv(fetchImpl, eco, name, facts.latest_version) : { checked: false, reason: "package_does_not_exist" };
    const typo = nearestPopular(eco, name);
    const v = verdictFor(eco, name, facts, adv, typo);
    return {
      ok: true,
      result: {
        ecosystem: eco,
        name,
        checked_at: new Date().toISOString(),
        verdict: v.verdict,
        reasons: v.reasons,
        summary: v.summary,
        age_days: v.age_days ?? null,
        facts,
        advisories: adv,
        lookalike: typo,
        sources: ["registry", "downloads API", "api.osv.dev", eco === "npm" ? "api.deps.dev" : "pypi.org JSON"],
        note: "Signals, not a guarantee. A clean result does not prove a package is safe.",
      },
    };
  },
};
