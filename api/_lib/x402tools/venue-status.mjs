// venue-status: paid pre-check for agent actions (trade / cancel / deposit /
// withdraw / payment) against venues with OFFICIAL status feeds only:
// Coinbase, Coinbase Developer Platform (CDP), Kraken, Base, Stripe.
// We never fetch caller-supplied URLs. A stale or unreachable source returns
// decision "unknown" for that venue and the shared paid handler does not
// settle (502, charged:false). Cache: 60s fresh, 120s hard expiry.
// Free preview: /api/x402/venue-status-preview (dedicated handler below,
// exactly one venue, no 10-minute preview cache).
import { capFetchTimeout } from "./common.mjs";
import { parseJsonObjectBody } from "../json-body.mjs";

export const VENUE_SOURCES = {
  coinbase: {
    label: "Coinbase",
    official: "https://status.coinbase.com",
    feeds: [{ url: "https://status.coinbase.com/api/v2/summary.json", kind: "statuspage" }],
  },
  "coinbase-cdp": {
    label: "Coinbase Developer Platform",
    official: "https://status.coinbase.com",
    // cdpstatus.coinbase.com redirects here. Use the final host and do not follow redirects.
    feeds: [{ url: "https://status.coinbase.com/api/v2/summary.json", kind: "statuspage", cdp: true }],
  },
  kraken: {
    label: "Kraken",
    official: "https://status.kraken.com",
    feeds: [
      { url: "https://status.kraken.com/api/v2/summary.json", kind: "statuspage" },
      { url: "https://api.kraken.com/0/public/SystemStatus", kind: "kraken-system" },
    ],
  },
  base: {
    label: "Base",
    official: "https://status.base.org",
    feeds: [{ url: "https://status.base.org/api/v2/summary.json", kind: "statuspage" }],
  },
  stripe: {
    label: "Stripe",
    official: "https://www.stripestatus.com",
    feeds: [{ url: "https://www.stripestatus.com/api/v2/summary.json", kind: "statuspage", stripe: true }],
  },
};

const ACTIONS = ["trade", "cancel", "deposit", "withdraw", "payment"];
const MODES = ["all", "any"];
const POLICIES = ["block", "warn"];
const FRESH_MS = 60e3;
const HARD_MS = 120e3;
const FETCH_TIMEOUT_MS = 3000;
const MAX_VENUES = 10;
const ALLOWED_FEED_HOSTS = new Set([
  "status.coinbase.com",
  "status.kraken.com",
  "api.kraken.com",
  "status.base.org",
  "www.stripestatus.com",
]);
const KNOWN_COMPONENT_STATUSES = new Set([
  "operational",
  "degraded_performance",
  "partial_outage",
  "major_outage",
  "under_maintenance",
]);

// Cache of successful source fetches: url -> { at, data, source_updated_at }.
// "at" is our fetch time (injected now), never page.updated_at.
const CACHE = new Map();
export function resetVenueStatusCache() { CACHE.clear(); }
export const __resetVenueStatusCache = resetVenueStatusCache;

function asNow(now) {
  if (typeof now === "function") return () => Number(now()) || Date.now();
  if (Number.isFinite(now)) return () => Number(now);
  return () => Date.now();
}

function assertAllowedFeedUrl(url) {
  const u = new URL(url);
  if (u.protocol !== "https:" || !ALLOWED_FEED_HOSTS.has(u.hostname.toLowerCase())) {
    throw new Error("feed_host_not_allowed");
  }
  return u;
}

async function fetchSource(f, url, nowMs) {
  const cached = CACHE.get(url);
  const age = cached ? nowMs() - cached.at : Infinity;
  if (cached && age < FRESH_MS) {
    return { ok: true, cached: true, data: cached.data, at: cached.at, source_updated_at: cached.source_updated_at };
  }
  try {
    assertAllowedFeedUrl(url);
    const res = await f(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: "manual",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; sipiteno-venue-status/1.0)", Accept: "application/json" },
    });
    if (res.status >= 300 && res.status < 400) throw new Error("redirect_not_followed");
    if (res.url) {
      const finalHost = new URL(res.url).hostname.toLowerCase();
      if (!ALLOWED_FEED_HOSTS.has(finalHost)) throw new Error("redirect_host_not_allowed");
    }
    if (res.status !== 200) throw new Error("http_" + res.status);
    const data = JSON.parse(await res.text());
    if (!data || typeof data !== "object") throw new Error("malformed_json");
    const at = nowMs();
    let source_updated_at = null;
    try { source_updated_at = data.page && data.page.updated_at ? new Date(data.page.updated_at).toISOString() : null; } catch { source_updated_at = null; }
    CACHE.set(url, { at, data, source_updated_at });
    return { ok: true, cached: false, data, at, source_updated_at };
  } catch (e) {
    // A newer fetch failed. Do not serve the older cached success.
    CACHE.delete(url);
    return { ok: false, error: String((e && e.message) || e).slice(0, 120) };
  }
}

// --- statuspage parsing -----------------------------------------------------

function pageIndicator(data) {
  // Statuspage v2 puts the indicator on the top-level status object.
  // Some fixtures nest it under page.status; accept both.
  if (data && data.status && data.status.indicator) return data.status.indicator;
  if (data && data.page && data.page.status && data.page.status.indicator) return data.page.status.indicator;
  return null;
}

function pageIndicatorSeverity(data) {
  const ind = pageIndicator(data);
  if (ind === "none") return 0;
  if (ind === "minor") return 1;
  if (ind === "major" || ind === "critical") return 3;
  return -1; // unknown indicator => unknown
}

function componentSeverity(status) {
  if (status === "operational") return 0;
  if (status === "degraded_performance") return 1;
  if (status === "partial_outage" || status === "major_outage") return 3;
  if (status === "under_maintenance") return 2;
  return -1; // unknown component status => unknown
}

function windowSeverity(impact, latestBody) {
  if (impact === "maintenance") return /degrad/i.test(String(latestBody || "")) ? 1 : 2;
  if (impact === "critical" || impact === "major") return 3;
  if (impact === "minor") return 1;
  return 2;
}

function latestUpdateBody(w) {
  const ups = Array.isArray(w && w.incident_updates) ? w.incident_updates : [];
  let latest = null, t = -Infinity;
  for (const u of ups) {
    const c = u && u.created_at ? Date.parse(u.created_at) : NaN;
    if (Number.isFinite(c) && c >= t) { t = c; latest = u; }
  }
  if (!latest && ups.length) latest = ups[0];
  if (latest && latest.body) return String(latest.body);
  return ups.map((u) => String((u && u.body) || "")).join(" ");
}

// A window is active if status is in_progress, OR scheduled and now is inside
// [scheduled_for, scheduled_until]. A scheduled entry whose scheduled_until is
// in the past never blocks (stale entry, needs review); in_progress stays
// active even after scheduled_until. completed/resolved are ignored.
function classifyWindow(w, now) {
  const status = String((w && w.status) || "").toLowerCase();
  if (status === "completed" || status === "resolved") return { kind: "ignore" };
  const from = w && w.scheduled_for ? Date.parse(w.scheduled_for) : NaN;
  const until = w && w.scheduled_until ? Date.parse(w.scheduled_until) : NaN;
  const scheduled = Number.isFinite(from) ? from : null;
  const end = Number.isFinite(until) ? until : null;
  if (status === "in_progress") return { kind: "active" };
  if (status === "scheduled") {
    if (end !== null && end < now) return { kind: "stale_scheduled" };
    if (scheduled === null) return { kind: "ignore" };
    if (now < scheduled) return { kind: "upcoming", start: scheduled };
    // scheduled counts only while now is inside [scheduled_for, scheduled_until]
    if (end !== null && now > end) return { kind: "stale_scheduled" };
    return { kind: "active" };
  }
  // incidents without explicit windows: treat non-resolved incidents as active
  return { kind: "active" };
}

function windowRecord(w, active, sourceUrl) {
  return {
    title: String((w && w.name) || "").slice(0, 160),
    status: String((w && w.status) || ""),
    impact: String((w && w.impact) || ""),
    scheduled_for: (w && w.scheduled_for) || null,
    scheduled_until: (w && w.scheduled_until) || null,
    active,
    source_url: sourceUrl,
  };
}

function isKrakenAssetSpecificName(name) {
  const n = String(name || "");
  if (/(funding|deposit|withdraw|delist|selected assets)/i.test(n)) return true;
  if (/\([A-Z0-9]{2,10}\)/.test(n)) return true;
  if (/payment methods/i.test(n)) return true;
  return false;
}

function krakenOnlyAssetSpecific(components, sp) {
  const bad = (components || []).filter((c) => c && c.status && c.status !== "operational");
  if (!bad.length) {
    const incidents = Array.isArray(sp && sp.incidents) ? sp.incidents : [];
    return incidents.length > 0 && incidents.every((w) => assetSpecificWindow(w, (w.components || []).map((c) => (c && typeof c === "object" ? c.name : c))));
  }
  return bad.every((c) => isKrakenAssetSpecificName(c.name));
}

function isInformationalNotice(w) {
  const title = String((w && w.name) || "");
  const impact = String((w && w.impact) || "").toLowerCase();
  if (impact === "none" || impact === "informational") return true;
  if (/\b(now available|announcement|informational notice)\b/i.test(title)) return true;
  return false;
}

function componentRelevantToAction(name, action) {
  const n = String(name || "").toLowerCase();
  if (!n) return false;
  const funding = /(funding|deposit|withdraw|payment method|acquirer)/.test(n);
  const trading = /(trad|exchange|order|market|spot|api|websocket|matching)/.test(n);
  if (action === "deposit" || action === "withdraw") return funding || trading || /payment/.test(n);
  if (action === "payment") return /payment|acquirer|api|checkout|global payments|transfer|sepa|method/.test(n) || trading;
  // trade / cancel: funding-only components are not trading-relevant
  if (funding && !trading) return false;
  return true;
}

function windowAffectsAction(w, compNames, action) {
  if (isInformationalNotice(w)) return false;
  if (!compNames.length) return true; // no component list: venue-wide, unless informational
  return compNames.some((n) => componentRelevantToAction(n, action));
}

function assetSpecificWindow(w, compNames) {
  const title = String((w && w.name) || "");
  const hay = (title + " " + compNames.join(" ")).toLowerCase();
  if (/(funding|deposit|withdraw|delist|selected assets|asset)/i.test(hay)) return true;
  if (compNames.length > 0 && compNames.every((n) => /^[A-Z0-9]{2,10}$/.test(n))) return true;
  return false;
}

const KRAKEN_SYS_PHASES = ["online", "maintenance", "cancel_only", "post_only", "limit_only"];
function krakenSysSeverity(status) {
  const s = String(status || "").toLowerCase();
  if (s === "online") return { sev: 0, phase: "normal" };
  if (KRAKEN_SYS_PHASES.includes(s)) return { sev: s === "maintenance" ? 2 : 2, phase: s };
  return { sev: 2, phase: "maintenance" }; // unknown SystemStatus value: fail closed
}

// Evaluate one venue from its fetched sources.
function evalVenue(venue, results, v, now) {
  const reasons = [];
  const activeWindows = [];
  const nextMaintCandidates = [];
  const sources = results.map((r) => ({ url: r.url, fetched_at: r.fetched_at, source_updated_at: r.source_updated_at ?? null, ok: Boolean(r.ok) }));

  if (results.some((r) => !r.ok)) {
    const failed = results.filter((r) => !r.ok);
    reasons.push({
      code: "source_unavailable",
      message: "required official source failed (" + failed.map((r) => r.url).join(", ") + "); venue status is unknown and this call is not charged",
      source_url: failed[0].url,
    });
    return { venue, can_act: false, decision: "unknown", phase: "unknown", reasons, active_windows: [], next_maintenance: null, schedule_coverage: "structured", sources };
  }

  let worst = 0;
  let phase = "normal";
  const warnings = [];
  let cancelOnlyCancel = false;

  const setWorst = (sev, ph) => {
    if (sev > worst) { worst = sev; if (ph) phase = ph; }
  };

  const statuspageFeeds = results.filter((r) => r.feed.kind === "statuspage");
  const sysFeed = results.find((r) => r.feed.kind === "kraken-system");
  const sp = statuspageFeeds.length ? statuspageFeeds[0].data : null;

  if (sp) {
    const feed = statuspageFeeds[0].feed;
    const sourceUrl = feed.url;
    if (!Array.isArray(sp.components) || sp.components.length === 0) {
      reasons.push({ code: "missing_components", message: "official status feed has an empty or missing components list; venue status is unknown and this call is not charged", source_url: sourceUrl });
      return { venue, can_act: false, decision: "unknown", phase: "unknown", reasons, active_windows: [], next_maintenance: null, schedule_coverage: "structured", sources };
    }
    const components = sp.components;
    const compName = new Map(components.map((c) => [c.id, c.name || c.id]));

    // Page-level indicator
    const indSev = pageIndicatorSeverity(sp);
    if (indSev < 0) {
      reasons.push({ code: "unknown_page_indicator", message: "status page reported an unrecognized indicator; venue status is unknown", source_url: sourceUrl });
      return { venue, can_act: false, decision: "unknown", phase: "unknown", reasons, active_windows: activeWindows, next_maintenance: null, schedule_coverage: "structured", sources };
    }
    const krakenMinorFromAssets = venue === "kraken" && indSev === 1 && krakenOnlyAssetSpecific(components, sp);
    if (indSev > 0 && !krakenMinorFromAssets) {
      setWorst(indSev, indSev === 1 ? "degraded" : "offline");
      reasons.push({ code: indSev === 1 ? "page_degraded" : "page_outage", message: "status page indicator is " + pageIndicator(sp), source_url: sp.page && sp.page.url ? sp.page.url : sourceUrl });
    } else if (krakenMinorFromAssets) {
      warnings.push({ code: "asset_specific_incident", message: "Kraken status page is partially degraded because of asset-specific funding issues; this does not block " + v.action + " for other assets", source_url: sourceUrl });
    }

    // Components: CDP judges only the "Coinbase Developer Platform" component/group.
    let judged = components;
    if (feed.cdp) {
      const cdpComps = components.filter((c) => /coinbase developer platform/i.test(String(c.name || "")));
      if (cdpComps.length) judged = cdpComps;
      // shared Coinbase maintenances from the CDP summary still apply below
    }
    for (const c of judged) {
      if (!c || !KNOWN_COMPONENT_STATUSES.has(String(c.status || ""))) {
        reasons.push({ code: "unknown_component_status", message: "component '" + ((c && c.name) || "unknown") + "' has an unrecognized status; venue status is unknown and this call is not charged", source_url: sourceUrl });
        return { venue, can_act: false, decision: "unknown", phase: "unknown", reasons, active_windows: activeWindows, next_maintenance: null, schedule_coverage: "structured", sources };
      }
      const sev = componentSeverity(c.status);
      if (sev > 0) {
        if (venue === "kraken" && isKrakenAssetSpecificName(c.name) && sev < 3) {
          const matches = v.asset && String(c.name || "").toLowerCase().includes(String(v.asset).toLowerCase());
          if (matches) {
            setWorst(sev, sev === 1 ? "degraded" : "maintenance");
            reasons.push({ code: "asset_specific_incident", message: "component '" + c.name + "' is " + c.status + " for asset " + v.asset, source_url: sourceUrl });
          } else if (v.action === "deposit" || v.action === "withdraw") {
            warnings.push({ code: "asset_specific_incident", message: "component '" + c.name + "' is " + c.status + "; asset-specific, so " + v.action + " is warned rather than blocked for every asset", source_url: sourceUrl });
          }
          continue;
        }
        setWorst(sev, sev === 1 ? "degraded" : sev === 2 ? "maintenance" : "offline");
        reasons.push({ code: "component_" + c.status, message: "component '" + c.name + "' is " + c.status, source_url: sourceUrl });
      }
    }

    // Incidents + scheduled maintenances
    const windows = [...(Array.isArray(sp.scheduled_maintenances) ? sp.scheduled_maintenances : []), ...(Array.isArray(sp.incidents) ? sp.incidents : [])];
    for (const w of windows) {
      const cls = classifyWindow(w, now);
      if (cls.kind === "ignore") continue;
      if (cls.kind === "stale_scheduled") {
        reasons.push({ code: "stale_scheduled_window", message: "scheduled window '" + w.name + "' has scheduled_until in the past but was never completed; needs review, not blocking", source_url: sourceUrl });
        continue;
      }
      if (cls.kind === "upcoming") {
        if (Number.isFinite(cls.start) && cls.start <= now + (v.horizon_hours || 168) * 3600e3) nextMaintCandidates.push({ at: cls.start, title: String(w.name || ""), source_url: sourceUrl });
        continue;
      }
      const compNames = (Array.isArray(w.components) ? w.components : []).map((c) => {
        if (c && typeof c === "object") return String(c.name || c.id || "");
        return String(compName.get(c) || c || "");
      });
      const body = latestUpdateBody(w);
      const sev = windowSeverity(w.impact, body);
      const assetHit = v.asset && (compNames.some((n) => String(n).toLowerCase().includes(String(v.asset).toLowerCase())) || String(w.name || "").toLowerCase().includes(String(v.asset).toLowerCase()));
      if (!assetHit && !windowAffectsAction(w, compNames, v.action)) {
        reasons.push({ code: "informational_or_unrelated_window", message: "window '" + w.name + "' is an announcement or does not affect components relevant to " + v.action + "; not counted", source_url: sourceUrl });
        continue;
      }

      // Kraken: asset-specific incidents must not block all Kraken trading.
      if (venue === "kraken" && assetSpecificWindow(w, compNames)) {
        const matches = v.asset && (compNames.some((n) => String(n).toLowerCase().includes(String(v.asset).toLowerCase())) || String(w.name || "").toLowerCase().includes(String(v.asset).toLowerCase()));
        if (matches) {
          setWorst(sev, sev === 1 ? "degraded" : sev === 2 ? "maintenance" : "offline");
          reasons.push({ code: "asset_specific_incident", message: "incident '" + w.name + "' applies to asset " + v.asset, source_url: sourceUrl });
        } else if (v.action === "deposit" || v.action === "withdraw") {
          warnings.push({ code: "asset_specific_incident", message: "incident '" + w.name + "' is asset/funding specific; it does not block trading, but verify funding for " + v.action, source_url: sourceUrl });
        } else {
          warnings.push({ code: "asset_specific_incident", message: "incident '" + w.name + "' is asset/funding specific (" + (compNames.join(", ") || w.name) + "); it does not block " + v.action + " for other assets", source_url: sourceUrl });
        }
        activeWindows.push(windowRecord(w, true, sourceUrl));
        continue;
      }

      // Stripe: per-payment-method maintenances warn, core outages block.
      if (venue === "stripe" && sev >= 1) {
        const isCore = compNames.some((n) => /stripe api|global payments/i.test(String(n))) || /stripe api|global payments/i.test(String(w.name || ""));
        if (!isCore && sev < 3) {
          if (!v.asset) warnings.push({ code: "stripe_method_maintenance", message: "active maintenance '" + w.name + "' affects a payment method; no method specified, so payments are warned not blocked", source_url: sourceUrl });
          else if (compNames.some((n) => String(n).toLowerCase().includes(String(v.asset).toLowerCase())) || String(w.name || "").toLowerCase().includes(String(v.asset).toLowerCase())) {
            setWorst(sev, sev === 1 ? "degraded" : "maintenance");
            reasons.push({ code: "stripe_method_maintenance", message: "active maintenance '" + w.name + "' matches method " + v.asset, source_url: sourceUrl });
          } else warnings.push({ code: "stripe_method_maintenance", message: "active maintenance '" + w.name + "' does not match method " + v.asset, source_url: sourceUrl });
          activeWindows.push(windowRecord(w, true, sourceUrl));
          continue;
        }
      }

      setWorst(sev, sev === 1 ? "degraded" : sev === 2 ? "maintenance" : "offline");
      reasons.push({ code: sev === 1 ? "active_degraded_incident" : sev === 2 ? "active_maintenance" : "active_outage", message: (cls.kind === "active" ? "active " : "") + (w.impact || "incident") + ": " + w.name, source_url: sourceUrl });
      activeWindows.push(windowRecord(w, true, sourceUrl));
    }
  }

  // Kraken SystemStatus: "online" means the exchange API is up; "maintenance"
  // is maintenance; cancel_only allows cancel. Conflicts: more restrictive
  // result wins and both sources are cited.
  if (sysFeed) {
    const st = sysFeed.data && sysFeed.data.result ? sysFeed.data.result.status : null;
    const { sev, phase: sysPhase } = krakenSysSeverity(st);
    if (sev > 0) {
      if (sysPhase === "cancel_only" && v.action === "cancel") {
        cancelOnlyCancel = true;
        if (phase === "normal") phase = "cancel_only";
        reasons.push({ code: "kraken_cancel_only", message: "Kraken SystemStatus is cancel_only: cancel is permitted", source_url: sysFeed.url });
      } else {
        setWorst(sev, sysPhase);
        reasons.push({ code: "kraken_system_status", message: "Kraken SystemStatus reports " + st, source_url: sysFeed.url });
      }
    }
    if (sp) {
      const spSev = pageIndicatorSeverity(sp);
      if (spSev > 0 && sev > 0 && spSev !== sev) {
        reasons.push({ code: "kraken_sources_conflict", message: "statuspage and SystemStatus disagree; the more restrictive result was chosen (statuspage=" + pageIndicator(sp) + ", SystemStatus=" + st + ")", source_url: sysFeed.url });
      }
    }
  }

  // Degraded (severity 1) follows degraded_policy; maintenance/outage block.
  let decision;
  if (worst >= 2) decision = "block";
  else if (worst === 1) decision = v.degraded_policy === "warn" ? "allow_with_warning" : "block";
  else if (warnings.length) {
    const onlyAssetNotes = warnings.every((w) => w.code === "asset_specific_incident");
    // Asset-specific funding notes do not change a Kraken trade decision when no asset was requested.
    if (venue === "kraken" && v.action === "trade" && !v.asset && onlyAssetNotes) decision = "allow";
    else decision = "allow_with_warning";
  }
  else decision = "allow";
  for (const w of warnings) reasons.push(w);
  const canAct = decision !== "block" || cancelOnlyCancel;
  if (decision === "block" && cancelOnlyCancel) decision = "allow_with_warning";
  const finalPhase = worst >= 3 ? "offline" : worst === 2 ? (phase === "normal" ? "maintenance" : phase) : worst === 1 ? "degraded" : phase;

  const nextAt = nextMaintCandidates.length ? Math.min(...nextMaintCandidates.map((c) => c.at)) : null;
  const next_maintenance = nextAt ? new Date(nextAt).toISOString() : null;
  if (nextAt) reasons.push({ code: "upcoming_maintenance", message: "next scheduled window starts " + next_maintenance, source_url: nextMaintCandidates.find((c) => c.at === nextAt).source_url });

  return { venue, can_act: canAct, decision, phase: finalPhase, reasons, active_windows: activeWindows, next_maintenance, schedule_coverage: "structured", sources };
}

export const venueStatusTool = {
  slug: "venue-status",
  path: "/api/x402/venue-status",
  method: "GET",
  priceAtomic: 10000,
  priceLabel: "0.01",
  serviceName: "Sipiteno Venue Status",
  tags: ["status", "maintenance", "exchange", "agents"],
  description:
    "venue-status: before an agent trades, cancels, deposits, withdraws or pays on Coinbase, Coinbase CDP, Kraken, Base or Stripe, check their official status feeds first. Send venues and action; get a per-venue decision (allow, allow_with_warning, block), active incident and maintenance windows, next maintenance and phase. Official status feeds only; a stale or unreachable source returns unknown for that venue and is not charged. $0.01 USDC on Base. Free preview at /api/x402/venue-status-preview.",
  params: {
    venues: { description: "Comma-separated venue list: coinbase, coinbase-cdp, kraken, base, stripe (max 10)" },
    action: { description: "trade (default) | cancel | deposit | withdraw | payment" },
    mode: { description: "all (default) every venue must allow | any at least one usable venue" },
    degraded_policy: { description: "block (default) degraded blocks the action | warn degraded becomes allow_with_warning" },
    asset: { description: "Optional asset ticker, e.g. USDC; used for Kraken/Stripe asset-specific incidents" },
    horizon_hours: { description: "Look-ahead window for next maintenance, 1..720, default 168" },
  },
  required: ["venues"],
  exampleQuery: { venues: "coinbase", action: "trade" },
  outputSchema: {
    type: "object",
    properties: {
      can_act: { type: "boolean" },
      decision: { type: "string", enum: ["allow", "allow_with_warning", "block", "unknown"] },
      action: { type: "string" },
      mode: { type: "string" },
      checked_at: { type: "string" },
      valid_until: { type: "string" },
      available_venues: { type: "array" },
      next_maintenance: { type: ["string", "null"] },
      venues: { type: "array" },
    },
    required: ["can_act", "decision", "action", "mode", "checked_at", "valid_until", "available_venues", "next_maintenance", "venues"],
  },
  outputExample: {
    can_act: true,
    decision: "allow",
    action: "trade",
    mode: "all",
    checked_at: "2027-01-01T00:00:00.000Z",
    valid_until: "2027-01-01T00:02:00.000Z",
    available_venues: ["coinbase", "coinbase-cdp", "kraken", "base", "stripe"],
    next_maintenance: null,
    venues: [
      {
        venue: "coinbase",
        can_act: true,
        decision: "allow",
        phase: "normal",
        reasons: [],
        active_windows: [],
        next_maintenance: null,
        schedule_coverage: "structured",
        sources: [{ url: "https://status.coinbase.com/api/v2/summary.json", fetched_at: "2027-01-01T00:00:00.000Z", source_updated_at: null, ok: true }],
      },
    ],
  },
  validate(q) {
    const rawVenues = q ? q.venues : undefined;
    let list;
    if (Array.isArray(rawVenues)) {
      list = rawVenues.map((s) => String(s).trim().toLowerCase()).filter(Boolean);
    } else {
      const s = String(rawVenues === undefined || rawVenues === null ? "" : rawVenues).trim();
      if (!s) return { ok: false, error: "missing_venues", hint: "pass venues as a comma-separated list: coinbase, coinbase-cdp, kraken, base, stripe" };
      list = s.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
    }
    if (!list.length) return { ok: false, error: "missing_venues", hint: "supported: " + Object.keys(VENUE_SOURCES).join(", ") };
    if (list.length > MAX_VENUES) return { ok: false, error: "too_many_venues", hint: "max 10 venues per call" };
    if (new Set(list).size !== list.length) return { ok: false, error: "duplicate_venues", hint: "remove duplicate venue entries" };
    const unknown = list.filter((x) => !VENUE_SOURCES[x]);
    if (unknown.length) return { ok: false, error: "unknown_venue", hint: "unsupported venue(s): " + unknown.join(", ") + "; supported: " + Object.keys(VENUE_SOURCES).join(", ") };

    const action = q.action === undefined || q.action === null || String(q.action).trim() === "" ? "trade" : String(q.action).trim().toLowerCase();
    if (!ACTIONS.includes(action)) return { ok: false, error: "unsupported_action", hint: "supported: " + ACTIONS.join(", ") };
    const mode = q.mode === undefined || q.mode === null || String(q.mode).trim() === "" ? "all" : String(q.mode).trim().toLowerCase();
    if (!MODES.includes(mode)) return { ok: false, error: "unsupported_mode", hint: "supported: " + MODES.join(", ") };
    const degraded_policy = q.degraded_policy === undefined || q.degraded_policy === null || String(q.degraded_policy).trim() === "" ? "block" : String(q.degraded_policy).trim().toLowerCase();
    if (!POLICIES.includes(degraded_policy)) return { ok: false, error: "unsupported_degraded_policy", hint: "supported: " + POLICIES.join(", ") };

    let asset = null;
    if (q.asset !== undefined && q.asset !== null && String(q.asset).trim() !== "") {
      const a = String(q.asset).trim().toUpperCase();
      if (!/^[A-Z0-9]{2,15}$/.test(a)) return { ok: false, error: "invalid_asset", hint: "asset must match ^[A-Z0-9]{2,15}$" };
      asset = a;
    }

    let horizon_hours = 168;
    if (q.horizon_hours !== undefined && q.horizon_hours !== null && String(q.horizon_hours).trim() !== "") {
      const h = Number(q.horizon_hours);
      if (!Number.isFinite(h) || !Number.isInteger(h) || h < 1 || h > 720) return { ok: false, error: "invalid_horizon_hours", hint: "horizon_hours must be an integer 1..720" };
      horizon_hours = h;
    }

    return { ok: true, value: { venues: list, action, mode, degraded_policy, asset, horizon_hours } };
  },

  async run(v, { fetch: fetchImpl = fetch, now } = {}) {
    const nowMs = asNow(now);
    const f = capFetchTimeout(fetchImpl);
    const checked_at = new Date(nowMs()).toISOString();

    // Fetch every required source of every requested venue, in parallel.
    const perVenue = await Promise.all(v.venues.map(async (venue) => {
      const spec = VENUE_SOURCES[venue];
      const results = await Promise.all(spec.feeds.map(async (feed) => {
        const r = await fetchSource(f, feed.url, nowMs);
        return { feed, url: feed.url, ok: Boolean(r.ok), data: r.data, at: r.at, fetched_at: r.at ? new Date(r.at).toISOString() : null, source_updated_at: r.source_updated_at, error: r.error };
      }));
      return { venue, results };
    }));

    const venues = perVenue.map((pv) => evalVenue(pv.venue, pv.results, v, nowMs()));

    // Aggregate decision.
    const unknowns = venues.filter((x) => x.decision === "unknown");
    const usable = venues.filter((x) => x.decision === "allow" || x.decision === "allow_with_warning");
    const blocks = venues.filter((x) => x.decision === "block");
    let decision, can_act;
    if (v.mode === "any") {
      if (usable.length) {
        // Idea doc: mode=any may return a charged 200 if at least one venue is known and usable.
        // If any requested venue is unknown, do not return a plain allow; warn instead.
        decision = !unknowns.length && !blocks.length && usable.every((x) => x.decision === "allow") ? "allow" : "allow_with_warning";
        can_act = true;
      } else if (unknowns.length) {
        decision = "unknown";
        can_act = false;
      } else {
        decision = "block";
        can_act = false;
      }
    } else {
      if (unknowns.length) { decision = "unknown"; can_act = false; }
      else if (blocks.length) { decision = "block"; can_act = false; }
      else if (usable.some((x) => x.decision === "allow_with_warning")) { decision = "allow_with_warning"; can_act = true; }
      else { decision = "allow"; can_act = true; }
    }

    // next_maintenance across venues (null = none found in checked sources).
    const nextCandidates = venues.map((x) => x.next_maintenance).filter(Boolean).map((s) => Date.parse(s)).filter(Number.isFinite);
    const next_maintenance = nextCandidates.length ? new Date(Math.min(...nextCandidates)).toISOString() : null;

    // valid_until = earliest of oldest fetch + 120s and the next maintenance start.
    const fetchAts = perVenue.flatMap((pv) => pv.results.filter((r) => r.ok).map((r) => r.at));
    const hard = (fetchAts.length ? Math.min(...fetchAts) : nowMs()) + HARD_MS;
    const nextMs = next_maintenance ? Date.parse(next_maintenance) : Infinity;
    const valid_until = new Date(Math.min(hard, nextMs === Infinity ? hard : nextMs)).toISOString();

    const result = {
      can_act,
      decision,
      action: v.action,
      mode: v.mode,
      checked_at,
      valid_until,
      available_venues: Object.keys(VENUE_SOURCES),
      next_maintenance,
      venues,
    };

    // Fail closed: an unknown required venue means the shared paid handler
    // must not settle. mode=any with at least one usable venue still settles.
    if (decision === "unknown") {
      return { ok: false, status: 502, error: "venue_status_unknown", body: result };
    }
    return { ok: true, result };
  },
};

// Dedicated free preview for venue-status. The generic preview caches responses
// for 10 minutes, which is far too long for a live status decision, so this
// handler bypasses that cache entirely (no-store) and allows exactly one venue.
export async function serveVenueStatusPreview(req, res, deps = {}) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("CDN-Cache-Control", "no-store");
  res.setHeader("Vercel-CDN-Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  const raw = { ...(req.query || {}) };
  if (String(req.method || "GET").toUpperCase() === "POST") {
    const parsed = await parseJsonObjectBody(req, { allowEmpty: true });
    if (!parsed.ok) return res.status(parsed.status || 400).json({ ok: false, preview: true, charged: false, error: parsed.error || "invalid_body" });
    if (!parsed.empty) Object.assign(raw, parsed.value);
  }
  const keys = new Set(Object.keys(venueStatusTool.params));
  const q = Object.fromEntries(Object.entries(raw).filter(([k]) => keys.has(k)));
  const callerVenues = q.venues;
  if (callerVenues !== undefined) {
    const list = (Array.isArray(callerVenues) ? callerVenues : String(callerVenues).split(",")).map((s) => String(s).trim().toLowerCase()).filter(Boolean);
    if (list.length > 1) return res.status(400).json({ ok: false, preview: true, charged: false, error: "preview_one_venue", hint: "free preview allows exactly one venue; the paid endpoint accepts up to 10" });
  }
  const input = Object.keys(q).length ? q : { ...venueStatusTool.exampleQuery };
  const valid = venueStatusTool.validate(input);
  if (!valid.ok) {
    return res.status(400).json({ ok: false, preview: true, charged: false, error: valid.error, hint: valid.hint, example_query: venueStatusTool.exampleQuery });
  }
  let out;
  try {
    out = await Promise.resolve(venueStatusTool.run(valid.value, { fetch: capFetchTimeout((deps && deps.fetch) || globalThis.fetch) }));
  } catch (e) {
    out = { ok: false, status: 502, error: "venue_status_unknown", body: null, details: String((e && e.message) || e).slice(0, 160) };
  }
  const body = out && out.ok ? out.result : (out && out.body) || null;
  const v0 = body && Array.isArray(body.venues) && body.venues[0] ? body.venues[0] : null;
  const decision = v0 ? v0.decision : "unknown";
  const safeDecision = decision === "allow" || decision === "allow_with_warning" || decision === "block" ? decision : "unknown";
  const official = v0 ? (VENUE_SOURCES[v0.venue] ? VENUE_SOURCES[v0.venue].official : null) : null;
  const payload = {
    ok: true,
    preview: true,
    charged: false,
    result: {
      preview: true,
      venue: v0 ? v0.venue : String(input.venues || "").split(",")[0] || null,
      decision: safeDecision,
      phase: v0 ? v0.phase : "unknown",
      next_maintenance: body ? body.next_maintenance : null,
      official_source: official,
      note: safeDecision === "unknown" ? "official status feed could not be confirmed; this preview says unknown, not an all-clear" : "free preview of /api/x402/venue-status",
    },
  };
  if (safeDecision === "unknown" && out && out.error) payload.error = out.error;
  return res.status(200).json(payload);
}
