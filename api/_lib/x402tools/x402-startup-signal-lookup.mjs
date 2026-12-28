// Startup signal lookup: GitHub engineering signals for a tracked startup org,
// from the vc-deal-flow-signal dataset (commit velocity, contributor growth,
// signal type, stage, geography). Static snapshot, served as-of its fetch date.
import fs from "node:fs";
import path from "node:path";

const DATA_PATH = path.join(process.cwd(), "api", "_lib", "data", "signals-startups.json");
let cache = null;
function load() {
  if (!cache) cache = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
  return cache;
}

// Flatten every (sector, period, startup) row; pick the freshest row per org.
export function buildIndex(data) {
  const rows = [];
  const sectors = data.sectors || [];
  for (const sector of sectors) {
    const periods = sector.periods || {};
    for (const [period, p] of Object.entries(periods)) {
      for (const st of p.startups || []) {
        const org = String(st.githubUrl || st.name || "").replace(/.*github\.com\//, "").replace(/\/$/, "").toLowerCase();
        rows.push({ sector: sector.slug, sectorName: sector.name, period, asOf: st.lastSeen || null, org, ...st });
      }
    }
  }
  rows.sort((a, b) =>
    String(a.asOf || "0000-00-00").localeCompare(String(b.asOf || "0000-00-00")) ||
    String(a.period || "").localeCompare(String(b.period || ""))
  );
  rows.reverse();
  const byOrg = new Map();
  for (const r of rows) if (!byOrg.has(r.org)) byOrg.set(r.org, r);
  return { rows, byOrg, orgCount: byOrg.size, fetchedAt: (data._meta && data._meta.fetchedAt) || null };
}

export function lookup(index, orgSlug, sectorFilter) {
  const key = String(orgSlug || "").trim().toLowerCase();
  if (!key) return { error: "missing_org", hint: "org=langchain-ai" };
  const hit = index.byOrg.get(key);
  if (!hit) return { error: "org_not_tracked", hint: "921 GitHub orgs tracked; check spelling or use the github org slug", org: key };
  if (sectorFilter && hit.sector !== String(sectorFilter).toLowerCase()) return { error: "org_not_in_sector", org: key, sector: hit.sector };
  const row = {
    org: hit.org,
    name: hit.name,
    sector: hit.sector,
    sector_name: hit.sectorName,
    period: hit.period,
    stage: hit.stage || null,
    geography: hit.geography || null,
    commit_velocity_14d: hit.commitVelocity14d,
    commit_velocity_change: hit.commitVelocityChange || null,
    contributors: hit.contributors,
    contributor_growth: hit.contributorGrowth || null,
    new_repos: hit.newRepos,
    signal_type: hit.signalType || null,
    last_seen: hit.asOf,
    github_url: hit.githubUrl || null,
    website_url: hit.websiteUrl || null,
  };
  return { row, dataset_fetched_at: index.fetchedAt };
}

const r = (x) => (x === null ? null : x);

export const startupSignalLookupTool = {
  slug: "x402-startup-signal-lookup",
  path: "/api/x402/x402-startup-signal-lookup",
  priceAtomic: 5000,
  priceLabel: "0.005",
  serviceName: "Sipiteno Startup Signal Lookup",
  tags: ["startups", "github", "signals", "vc", "due-diligence", "lead-gen"],
  description:
    "GitHub engineering signals for a tracked startup org (x402-startup-signal-lookup): 14-day commit velocity, velocity change, contributors, contributor growth, new repos, signal type (deceleration, deploy spike, hiring burst, framework migration), stage, geography and sector. 921 GitHub orgs across 20 sectors, quarterly snapshots. Agents use it for VC due diligence, lead gen and market maps before a call. $0.005 USDC on Base. Params: org= (required, GitHub org slug), sector= (optional filter).",
  params: {
    org: { description: "GitHub org slug, e.g. langchain-ai" },
    sector: { description: "Optional sector slug filter matching the org sector", example: "enterprise-saas" },
  },
  required: ["org"],
  exampleQuery: { org: "langchain-ai" },
  outputSchema: {
    type: "object",
    properties: {
      org: { type: "string" }, name: { type: "string" },
      sector: { type: "string" }, sector_name: { type: "string" },
      period: { type: "string" },
      stage: { type: "string" }, geography: { type: "string" },
      commit_velocity_14d: { type: "number" }, commit_velocity_change: { type: "string" },
      contributors: { type: "number" }, contributor_growth: { type: "string" },
      new_repos: { type: "number" },
      signal_type: { type: "string" }, last_seen: { type: "string" },
      github_url: { type: "string" }, website_url: { type: "string" },
      dataset_fetched_at: { type: "string" }, source: { type: "string" }, note: { type: "string" },
    },
    required: ["org", "sector", "commit_velocity_14d", "last_seen", "source", "note"],
  },
  outputExample: {
    org: "langchain-ai", name: "langchain-ai", sector: "enterprise-saas", sector_name: "Enterprise SaaS",
    period: "q4-2026", stage: "Growth", geography: "US",
    commit_velocity_14d: 96, commit_velocity_change: "-28%",
    contributors: 467, contributor_growth: "+1%", new_repos: 0,
    signal_type: "Deceleration", last_seen: "2026-11-23",
    github_url: "https://github.com/langchain-ai", website_url: "https://www.langchain.com",
    dataset_fetched_at: "2026-11-23T10:05:33.391Z",
    source: "vc-deal-flow-signal GitHub tracking dataset",
    note: "Static snapshot: signals are as fresh as dataset_fetched_at. Patterns historically preceded fundraise announcements by three to six weeks.",
  },
  validate(q) {
    const org = String(q.org || "").trim();
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(org)) return { ok: false, error: "invalid_org", hint: "org=langchain-ai" };
    const sector = q.sector ? String(q.sector).trim() : null;
    if (sector && !/^[a-z0-9-]{1,40}$/.test(sector)) return { ok: false, error: "invalid_sector" };
    return { ok: true, value: { org, sector } };
  },
  async run({ org, sector }) {
    const index = buildIndex(load());
    const out = lookup(index, org, sector);
    if (out.error) return { ok: false, status: out.error === "org_not_tracked" ? 404 : 422, error: out.error, note: "no payment was taken", hint: out.hint };
    return {
      ok: true,
      result: {
        ...out.row,
        contributors: r(out.row.contributors),
        new_repos: r(out.row.new_repos),
        dataset_fetched_at: out.dataset_fetched_at,
        source: "vc-deal-flow-signal GitHub tracking dataset",
        note: "Static snapshot: signals are as fresh as dataset_fetched_at. Patterns historically preceded fundraise announcements by three to six weeks.",
      },
    };
  },
};
