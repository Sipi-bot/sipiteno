// Live scoreboard JSON. Missing fields stay null and the page labels them unknown.
const PBB = "https://paidbybots.com/stats";
const X402 = "https://x402stats.io/api/stats";

function num(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function pick(obj, path) {
  let cur = obj;
  for (const key of path) {
    if (!cur || typeof cur !== "object" || !(key in cur)) return null;
    cur = cur[key];
  }
  return cur == null ? null : cur;
}

async function fetchJson(fetchImpl, url) {
  const r = await fetchImpl(url, {
    headers: { Accept: "application/json", "User-Agent": "sipiteno-scoreboard/1.0" },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error("http_" + r.status);
  return r.json();
}

export function normalizeScoreboard({ pbb, stats, pbbError, statsError, fetchedAt }) {
  const listingsTotal = num(pick(pbb, ["listings", "total"]));
  const verified402 = num(pick(pbb, ["listings", "verified402"]));
  const sellers = num(pick(stats, ["snapshot", "sellers"]));
  const organicSellers = num(pick(stats, ["snapshot", "organicSellers"]));
  const volumeUsd = num(pick(stats, ["snapshot", "volumeUsd"]));
  const organicVolumeUsd = num(pick(stats, ["snapshot", "organicVolumeUsd"]));
  const medianSellerRevenueUsd = num(pick(stats, ["snapshot", "medianSellerRevenueUsd"]));
  const top10VolumeShare = num(pick(stats, ["snapshot", "top10VolumeShare"]));
  const facilitatorShare = Array.isArray(pick(stats, ["snapshot", "facilitatorShare"]))
    ? stats.snapshot.facilitatorShare
      .map((row) => ({
        facilitator: row && row.facilitator ? String(row.facilitator) : null,
        volumeUsd: num(row && row.volumeUsd),
        share: num(row && row.share),
      }))
      .filter((row) => row.facilitator)
    : null;
  const series = Array.isArray(stats && stats.series) ? stats.series.slice(-30).map((row) => ({
    date: row && row.date ? String(row.date) : null,
    transactions: num(row && row.transactions),
    volumeUsd: num(row && row.volumeUsd),
  })).filter((row) => row.date) : null;

  let washShare = null;
  if (volumeUsd != null && organicVolumeUsd != null && volumeUsd > 0) {
    washShare = (volumeUsd - organicVolumeUsd) / volumeUsd;
  }

  return {
    fetched_at: fetchedAt,
    sources: {
      paidbybots: { url: PBB, ok: !pbbError, error: pbbError || null, generatedAt: pick(pbb, ["generatedAt"]) },
      x402stats: {
        url: X402,
        ok: !statsError,
        error: statsError || null,
        methodologyVersion: pick(stats, ["methodologyVersion"]),
        computedAt: pick(stats, ["snapshot", "computedAt"]) || pick(stats, ["updatedAt"]),
      },
    },
    kpis: {
      verified_live_402s: verified402,
      listings_total: listingsTotal,
      verified_share: listingsTotal && verified402 != null ? verified402 / listingsTotal : null,
      organic_sellers: organicSellers,
      sellers_total: sellers,
      organic_seller_share: sellers && organicSellers != null ? organicSellers / sellers : null,
      organic_volume_usd: organicVolumeUsd,
      raw_volume_usd: volumeUsd,
      wash_share: washShare,
      median_seller_revenue_usd: medianSellerRevenueUsd,
      top10_volume_share: top10VolumeShare,
      distinct_query_ips: num(pick(pbb, ["killRules", "distinctQueryIps"])),
      claimed_listings: num(pick(pbb, ["killRules", "claimedListings"])),
    },
    series_30d: series,
    facilitator_share: facilitatorShare,
  };
}

export default async function handler(req, res, deps = {}) {
  const fetchImpl = deps.fetch || fetch;
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=600");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET, OPTIONS");
    return res.status(405).json({ error: "method_not_allowed" });
  }
  const fetchedAt = new Date().toISOString();
  let pbb = null;
  let stats = null;
  let pbbError = null;
  let statsError = null;
  try { pbb = await fetchJson(fetchImpl, PBB); } catch (e) { pbbError = String((e && e.message) || e).slice(0, 80); }
  try { stats = await fetchJson(fetchImpl, X402); } catch (e) { statsError = String((e && e.message) || e).slice(0, 80); }
  return res.status(200).json(normalizeScoreboard({ pbb, stats, pbbError, statsError, fetchedAt }));
}
