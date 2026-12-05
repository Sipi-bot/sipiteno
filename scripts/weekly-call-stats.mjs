#!/usr/bin/env node
// Read-only weekly call stats (Friday 17:00 Europe/Athens window).
// Usage: SOS_SUPABASE_URL=... SOS_SUPABASE_KEY=... SOS_DB_KEY=... node scripts/weekly-call-stats.mjs
// Or:    node scripts/weekly-call-stats.mjs --url https://sipiteno.com --key-env SOS_DB_KEY
// Never prints secrets or payer hashes.
import { rpc } from "../api/_lib/call-log.mjs";

const args = process.argv.slice(2);
const urlIdx = args.indexOf("--url");
if (urlIdx >= 0 && args[urlIdx + 1]) {
  const base = args[urlIdx + 1].replace(/\/$/, "");
  const key = process.env.SOS_DB_KEY || process.env.CRON_SECRET;
  if (!key) { console.error("missing SOS_DB_KEY or CRON_SECRET"); process.exit(2); }
  const r = await fetch(base + "/api/x402/_stats", { headers: { Authorization: "Bearer " + key } });
  const t = await r.text();
  console.log(r.status, t);
  process.exit(r.ok ? 0 : 1);
}
const r = await rpc(process.env, fetch, "sos_weekly_stats", {}, 8000);
if (!r.data) { console.error(r.error || "unavailable"); process.exit(1); }
console.log(JSON.stringify(r.data, null, 2));
process.exit(r.data.ok ? 0 : 1);
