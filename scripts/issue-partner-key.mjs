#!/usr/bin/env node
// Issue a sipi_ API key with plan "partner" for Apify / internal marketplace actors.
// Requires the same key store as card billing (Postgres or KV). Prints the plaintext
// key once. Never commit the key. Usage:
//   node scripts/issue-partner-key.mjs
import { generateApiKey, generateKeyId, hashApiKey } from "../api/_lib/billing-keys.mjs";
import { CARD_PLANS } from "../api/_lib/billing-config.mjs";
import { getBillingStore } from "../api/_lib/billing-store.mjs";

const store = getBillingStore(process.env);
if (!store) {
  console.error("No billing store configured. Set SOS_SUPABASE_URL / SOS_SUPABASE_KEY / SOS_DB_KEY, or KV / Upstash REST env.");
  process.exit(1);
}

const plan = CARD_PLANS.partner;
const api_key = generateApiKey();
const now = Date.now();
const rec = {
  key_hash: hashApiKey(api_key),
  key_id: generateKeyId(),
  plan: plan.id,
  quota_limit: plan.quota,
  quota_remaining: plan.quota,
  period_start: new Date(now).toISOString(),
  period_end: new Date(now + 3650 * 86400 * 1000).toISOString(),
  stripe_customer_id: null,
  stripe_subscription_id: "partner:" + generateKeyId(),
  status: "active",
};
await store.upsertKey(rec);
const digest = hashApiKey(api_key);
console.log(JSON.stringify({
  api_key,
  key_id: rec.key_id,
  plan: rec.plan,
  sha256: digest,
  note: "Copy api_key into the Apify Actor secret SIPITENO_PARTNER_KEY. Optionally add sha256 to PARTNER_KEYS. The plaintext is shown once.",
}, null, 2));
