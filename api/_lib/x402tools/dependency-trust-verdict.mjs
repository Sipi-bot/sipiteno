// dependency-trust-verdict: premium verdict on "can I trust this npm dependency?"
// Composites the package-guard signals (registry facts, OSV advisories, typosquat
// distance, install scripts) with live GitHub repo enrichment (security policy,
// funding file, last push, stars) into ONE answer: trust / caution / distrust with
// a confidence level and a plain-English bottom line. Positioning: provenance and
// supply-chain risk verdict - NOT formal verification and NOT an audit report.
// Charged only when the package registry resolves. Free preview at
// /api/x402/dependency-trust-verdict-preview.
import { packageGuardTool, nearestPopular, normName } from "./package-guard.mjs";

const UA = { "User-Agent": "SipitenoDependencyTrust/1.0 (+https://sipiteno.com)", Accept: "application/vnd.github+json" };
const DAY = 86400000;

function parseRepoUrl(url) {
  if (url && typeof url === "object") url = url.url; // npm registry returns {type, url}
  if (!url || typeof url !== "string") return null;
  const m = url.match(/github\.com[/:]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  if (!m) return null;
  const repo = m[2].replace(/\.git$/i, "");
  return { owner: m[1], repo };
}

async function getJson(fetchImpl, url) {
  const r = await fetchImpl(url, { headers: UA, signal: AbortSignal.timeout(8000) });
  if (r.status === 404) return { status: 404, data: null };
  if (!r.ok) throw new Error("upstream_http_" + r.status);
  return { status: r.status, data: await r.json() };
}

async function ghFileExists(fetchImpl, full, path) {
  try {
    const r = await getJson(fetchImpl, `https://api.github.com/repos/${full}/contents/${path}`);
    return r.status === 200 ? "present" : "missing";
  } catch {
    return "unknown";
  }
}

// Live GitHub enrichment for the repo the package points at. Every field is
// labeled with where it came from; when GitHub is unreachable or rate-limited
// the whole block degrades to checked:false with the reason - never guessed.
async function ghFacts(fetchImpl, repoUrl) {
  const parsed = parseRepoUrl(repoUrl);
  if (!parsed) {
    return { checked: false, reason: "no_github_repo_in_package_metadata", security_policy: "unknown", bug_bounty: "unknown", third_party_audit: "unknown" };
  }
  const full = `${parsed.owner}/${parsed.repo}`;
  try {
    const meta = await getJson(fetchImpl, `https://api.github.com/repos/${full}`);
    if (meta.status === 404) {
      return { checked: false, repo: full, reason: "repo_not_found_or_private", security_policy: "unknown", bug_bounty: "unknown", third_party_audit: "unknown" };
    }
    const d = meta.data || {};
    const [policy, policyDotGithub, funding] = await Promise.all([
      ghFileExists(fetchImpl, full, "SECURITY.md"),
      ghFileExists(fetchImpl, full, ".github/SECURITY.md"),
      ghFileExists(fetchImpl, full, ".github/FUNDING.yml"),
    ]);
    const security_policy = policy === "present" || policyDotGithub === "present" ? "present" : policy === "missing" && policyDotGithub === "missing" ? "missing" : "unknown";
    return {
      checked: true,
      repo: full,
      stars: typeof d.stargazers_count === "number" ? d.stargazers_count : null,
      open_issues: typeof d.open_issues_count === "number" ? d.open_issues_count : null,
      archived: d.archived === true,
      last_push: d.pushed_at || null,
      security_policy,
      bug_bounty: "unknown", // GitHub metadata does not disclose bounty programs; we do not guess
      third_party_audit: "not_found_publicly",
      funding_file: funding,
    };
  } catch (e) {
    const msg = String((e && e.message) || e);
    return { checked: false, repo: full, reason: msg.includes("403") ? "github_rate_limited" : "github_unreachable", security_policy: "unknown", bug_bounty: "unknown", third_party_audit: "unknown" };
  }
}

function daysSince(iso, now) {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY)) : null;
}

// Pure verdict composition - unit-tested offline.
export function dependencyTrustVerdict({ name }, facts, advisories, typo, gh, now = Date.now()) {
  const reasons = [];
  const r4 = (x) => (typeof x === "number" && Number.isFinite(x) ? Math.round(x * 10000) / 10000 : x);

  const maintenanceDays = daysSince(facts.latest_published, now);
  const ageDays = daysSince(facts.first_published, now);
  const weekly = facts.weekly_downloads;

  // hard blocks
  if (facts.exists === false) {
    return {
      verdict: "distrust",
      confidence: "high",
      reason: `no package named "${name}" exists on npm${typo.nearest ? ` - the name is 1-2 keystrokes from popular package "${typo.nearest.name}", a classic hallucinated/typosquat pattern` : ""}`,
      bottom_line: `Do not install "${name}". The npm registry has no such package; if an AI or a README suggested it, it is either hallucinated or a squat.`,
      checked_at: new Date(now).toISOString(),
    };
  }
  if (facts.unpublished) {
    return {
      verdict: "distrust",
      confidence: "high",
      reason: `"${name}" was published once and later removed from npm`,
      bottom_line: `"${name}" was unpublished from npm. Whatever is pinned in a lockfile may differ from what ships now; do not fresh-install it.`,
      checked_at: new Date(now).toISOString(),
    };
  }
  if (facts.security_holding) reasons.push("npm_security_holding_package");
  if (advisories.checked && advisories.malware_advisories && advisories.malware_advisories.length) reasons.push(`osv_malware_advisory:${advisories.malware_advisories.map((v) => v.id).join(",")}`);
  if (facts.deprecated) reasons.push("deprecated");
  if (advisories.checked && advisories.advisories_listing_latest_version && advisories.advisories_listing_latest_version.length) reasons.push(`advisories_on_latest_version:${advisories.advisories_listing_latest_version.map((v) => v.id).join(",")}`);
  if (facts.install_scripts && facts.install_scripts.length) reasons.push(`install_scripts_run:${facts.install_scripts.join(",")}`);
  if (ageDays != null && ageDays < 30) reasons.push(`first_published_${ageDays}_days_ago`);
  if (!typo.is_popular && typo.nearest && !(weekly != null && weekly >= 1000000)) reasons.push(`name_close_to_popular_package:${typo.nearest.name}(distance_${typo.nearest.distance})`);
  if (maintenanceDays != null && maintenanceDays > 730) reasons.push(`no_release_for_${Math.floor(maintenanceDays / 30)}_months`);
  if (weekly != null && weekly < 100) reasons.push(`only_${weekly}_downloads_last_week`);
  if (weekly == null) reasons.push("download_count_unavailable");

  // confidence: which independent sources actually answered
  const sources = [];
  if (facts.exists) sources.push("npm_registry");
  if (weekly != null) sources.push("npm_downloads");
  if (advisories.checked) sources.push("osv");
  if (gh.checked) sources.push("github_repo");
  const confidence = sources.length >= 3 ? "high" : sources.length === 2 ? "medium" : "low";

  const hardBad = reasons.some((r) => r.startsWith("osv_malware") || r.startsWith("npm_security_holding") || r.startsWith("advisories_on_latest"));
  const structural = reasons.filter((r) => r.startsWith("install_scripts") || r.startsWith("name_close_to") || r.startsWith("first_published") || r.startsWith("no_release_for") || r.startsWith("only_") || r === "deprecated" || r.startsWith("download_count_unavailable"));
  const verdict = hardBad ? "distrust" : structural.length ? "caution" : "trust";

  const ghNote = gh.checked
    ? `GitHub: ${gh.repo}, ${gh.stars ?? "?"} stars, last push ${gh.last_push ? gh.last_push.slice(0, 10) : "?"}${gh.archived ? ", ARCHIVED" : ""}, security policy ${gh.security_policy}`
    : `GitHub enrichment unavailable (${gh.reason || "no repo"})`;
  if (gh.checked && gh.archived) reasons.push("repo_archived");
  if (gh.checked && gh.security_policy === "missing") reasons.push("no_security_policy_in_repo");

  const bottomLines = [];
  if (verdict === "distrust") {
    bottomLines.push(`Do not install "${name}" in an agent's environment: ${hardBad ? "a malware or security advisory is on record for it" : "npm has replaced or removed it"}.`);
  } else if (verdict === "caution") {
    bottomLines.push(`"${name}" is real but carries supply-chain risk you must accept deliberately: ${structural.slice(0, 3).join("; ")}.`);
  } else {
    bottomLines.push(`"${name}" passes provenance checks: established, maintained, no known malware or advisories on the latest version${typo.is_popular ? ", widely used" : ""}.`);
  }
  bottomLines.push(`This is a provenance and supply-chain risk verdict from live public data, not a formal verification or a code audit.`);

  return {
    verdict,
    confidence,
    package: name,
    provenance: {
      first_published: facts.first_published || null,
      latest_version: facts.latest_version || null,
      latest_published: facts.latest_published || null,
      maintainers: facts.maintainers != null ? facts.maintainers : null,
      repository: facts.repository || null,
      version_count: facts.version_count ?? null,
      license: facts.license || null,
    },
    audit_status: {
      security_policy: gh.security_policy || "unknown",
      bug_bounty: gh.bug_bounty || "unknown",
      third_party_audit: gh.third_party_audit || "unknown",
      note: "audit and bounty programs are only reported when publicly disclosed in repo metadata; absence is not evidence of absence",
    },
    supply_chain: {
      typosquat_check: typo.is_popular ? "is_a_popular_package" : typo.nearest ? `close_to_${typo.nearest.name}_distance_${typo.nearest.distance}` : "no_close_popular_match",
      install_scripts: facts.install_scripts || [],
      maintenance_freshness_days: maintenanceDays,
      weekly_downloads: weekly,
      advisories_total: advisories.checked ? advisories.total_advisories : null,
      osv_checked: Boolean(advisories.checked),
      github: gh.checked ? { checked: true, stars: gh.stars, archived: gh.archived, last_push: gh.last_push, security_policy: gh.security_policy } : { checked: false, reason: gh.reason },
    },
    reasons,
    reason: reasons.length ? reasons.join("; ") : "no red flags in registry, advisories, or repo metadata",
    bottom_line: bottomLines.join(" "),
    github_note: ghNote,
    confidence_note: `confidence ${confidence} from ${sources.length} independent live sources (${sources.join(", ")})${sources.length < 3 ? " - some public sources did not answer; absence of flags is weaker evidence" : ""}`,
    headline: `${verdict} (${confidence} confidence): ${name}${facts.latest_version ? `@${facts.latest_version}` : ""} - ${facts.install_scripts && facts.install_scripts.length ? "runs install scripts" : "no install scripts"}, ${maintenanceDays != null ? `last release ${Math.floor(maintenanceDays / 30)} mo ago` : "release history unavailable"}`,
    sources: ["registry.npmjs.org", "api.npmjs.org", "api.osv.dev", "api.deps.dev", gh.checked ? "api.github.com" : "api.github.com (unavailable)"],
    positioning_note: "provenance and supply-chain risk verdict - not formal verification, not a security audit, and not a guarantee the code is correct",
    checked_at: new Date(now).toISOString(),
  };
}

export const dependencyTrustVerdictTool = {
  slug: "dependency-trust-verdict",
  path: "/api/x402/dependency-trust-verdict",
  priceAtomic: 50000,
  priceLabel: "0.05",
  serviceName: "Sipiteno Dependency Trust Verdict",
  tags: ["npm", "supply-chain", "dependency", "typosquat", "agents", "verdict", "coding-agents", "provenance"],
  description:
    "Premium verdict before your agent installs an npm dependency: provenance (first publish, maintainers, repo), OSV advisories incl. malware, typosquat distance, install scripts, maintenance freshness, download anomalies, plus live GitHub enrichment (security policy, archived flag, last push). One trust / caution / distrust answer with confidence and a plain-English bottom line. $0.05 on Base. Free preview at /api/x402/dependency-trust-verdict-preview.",
  params: {
    package: { type: "string", description: "npm package name, e.g. express or @types/node. An owner/repo GitHub slug is resolved by searching npm for a package whose repo matches." },
  },
  required: ["package"],
  exampleQuery: { package: "express" },
  outputSchema: {
    type: "object",
    properties: {
      verdict: { type: "string", enum: ["trust", "caution", "distrust"] },
      confidence: { type: "string", enum: ["high", "medium", "low"] },
      package: { type: "string" },
      provenance: { type: "object" },
      audit_status: { type: "object" },
      supply_chain: { type: "object" },
      reasons: { type: "array", items: { type: "string" } },
      reason: { type: "string" },
      bottom_line: { type: "string" },
      headline: { type: "string" },
      confidence_note: { type: "string" },
      positioning_note: { type: "string" },
      sources: { type: "array", items: { type: "string" } },
      upstream_guard_verdict: { type: "string" }, source: { type: "string" },
      github_note: { type: "string" }, formula_note: { type: "string" },
      checked_at: { type: "string" },
    },
    required: ["verdict", "confidence", "package", "provenance", "supply_chain", "bottom_line", "headline", "checked_at"],
  },
  outputExample: {
    verdict: "trust",
    confidence: "high",
    package: "express",
    provenance: { version: "5.1.0", maintained: true },
    supply_chain: { install_scripts: false, advisories: 0 },
    headline: "trust (high confidence): express@5.1.0 - no install scripts, last release 1 mo ago",
    bottom_line: '"express" passes provenance checks: established, maintained, no known malware or advisories on the latest version, widely used. This is a provenance and supply-chain risk verdict from live public data, not a formal verification or a code audit.',
    checked_at: "2026-12-19T16:00:00.000Z",
  },
  validate(v) {
    const raw = String(v.package || "").trim();
    if (!raw) return { ok: false, error: "PACKAGE_REQUIRED (?package=npm-name, e.g. express)" };
    if (/^[\w.-]+\/[\w.-]+$/.test(raw)) return { ok: true, value: { package: raw, isRepoSlug: true } };
    const NPM_NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]{0,213}$/;
    if (!NPM_NAME.test(raw.toLowerCase())) return { ok: false, error: "PACKAGE_INVALID (npm name like express or @types/node, or owner/repo)" };
    return { ok: true, value: { package: raw.toLowerCase(), isRepoSlug: false } };
  },
  async run(q, { fetch: fetchImpl } = {}) {
    const f = fetchImpl || fetch;
    let name = q.package;
    if (q.isRepoSlug) {
      // resolve owner/repo -> npm package via registry search, verify repo match
      try {
        const r = await f(`https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(name)}&size=10`, { headers: { Accept: "application/json", "User-Agent": UA["User-Agent"] }, signal: AbortSignal.timeout(8000) });
        const d = r.ok ? await r.json() : null;
        const hit = (d && d.objects || []).map((o) => o.package).find((p) => (p.links && p.links.repository && p.links.repository.toLowerCase().includes(name.toLowerCase())) || p.name.toLowerCase() === name.split("/")[1].toLowerCase());
        if (!hit) return { ok: false, status: 404, error: "npm_package_for_repo_not_found", note: "no payment was taken", hint: "use the npm package name directly, e.g. ?package=express" };
        name = hit.name;
      } catch (e) {
        return { ok: false, status: 502, error: "registry_unresolved", note: "no payment was taken", details: String((e && e.message) || e).slice(0, 120) };
      }
    }
    // signals from the package-guard pipeline (same sources, one live pass)
    const pg = await packageGuardTool.run({ eco: "npm", name }, { fetch: f });
    if (!pg.ok) {
      return { ok: false, status: pg.status || 502, error: "registry_unresolved", note: "no payment was taken", details: String(pg.error || "").slice(0, 120) };
    }
    const R = pg.result;
    const typo = nearestPopular("npm", name);
    const gh = await ghFacts(f, R.facts && R.facts.repository);
    const verdict = dependencyTrustVerdict({ name }, R.facts || {}, R.advisories || { checked: false }, typo, gh);
    return {
      ok: true,
      result: {
        ...verdict,
        upstream_guard_verdict: R.verdict,
        source: "package-guard registry/OSV signals + live GitHub repo enrichment",
        formula_note: "distrust when an OSV malware advisory, an npm security holding package, or advisories on the latest version exist, or the package does not exist. caution when install scripts run, the name sits 1-2 edits from a popular package, the package is under 30 days old, releases stopped for 2+ years, weekly downloads are under 100 or unavailable, the repo is archived, or the repo has no security policy. trust otherwise. confidence high/medium/low counts how many of npm registry, npm downloads, OSV, GitHub answered live.",
      },
    };
  },
};
