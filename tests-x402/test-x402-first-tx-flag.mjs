
import { computeFlagProfile, FLAG_VERSION, firstTxFlagTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-first-tx-flag.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const NOW = "2026-12-13T00:00:00Z";

const veteran = computeFlagProfile({ registry_joined_at: "2026-01-15T00:00:00Z", payments_made: 24, distinct_sellers: 6, wallet_age_days: 210, now: NOW });
check("veteran verdict", veteran.verdict === "veteran");
check("veteran full score", veteran.score === 10);
check("veteran signals true", Object.values(veteran.signals).every(Boolean));
check("veteran reasons", veteran.reasons.length === 6 && veteran.reasons.every((r) => typeof r.reason === "string" && r.reason.length > 5));
check("version ftx.v1", veteran.version === FLAG_VERSION && FLAG_VERSION === "ftx.v1");

const established = computeFlagProfile({ payments_made: 6, distinct_sellers: 3, wallet_age_days: 100, now: NOW });
check("established verdict", established.verdict === "established");
check("established no registry flag", established.flags.includes("NO_REGISTRY_IDENTITY"));
check("wallet tenure true", established.signals.wallet_tenure === true);

const rookie = computeFlagProfile({ payments_made: 0, distinct_sellers: 0, wallet_age_days: 400, now: NOW });
check("rookie verdict", rookie.verdict === "rookie");
check("rookie_with_wallet flag", rookie.flags.includes("ROOKIE_WITH_WALLET"));
check("rookie history false", rookie.signals.history_exists === false);
check("rookie wallet tenure true", rookie.signals.wallet_tenure === true);

const unknown = computeFlagProfile({});
check("unknown empty", unknown.verdict === "unknown");
const unknown2 = computeFlagProfile({ payments_made: "many", wallet_age_days: null });
check("unknown unparsable", unknown2.verdict === "unknown");
check("unknown null payments", unknown.total_payments === null);

const fresh = computeFlagProfile({ registry_joined_at: "2026-12-01T00:00:00Z", payments_made: 7, distinct_sellers: 4, wallet_age_days: 30, now: NOW });
check("fresh registry tenure false", fresh.signals.registry_tenure === false);
check("fresh single-flag established", fresh.verdict === "established");

const single = computeFlagProfile({ payments_made: 8, distinct_sellers: 1, wallet_age_days: 200, now: NOW });
check("single seller flag", single.flags.includes("SINGLE_SELLER_HISTORY"));

const isoVariants = computeFlagProfile({ registry_joined_at: "2026-03-01", payments_made: 25, distinct_sellers: 5, wallet_age_days: 120, now: NOW });
check("date-only ISO parses", isoVariants.signals.registry_tenure === true);

const nullRegistry = computeFlagProfile({ registry_joined_at: null, payments_made: 30, distinct_sellers: 8, wallet_age_days: 300, now: NOW });
check("null registry ok", nullRegistry.verdict === "veteran");
check("null registry flagged", nullRegistry.flags.includes("NO_REGISTRY_IDENTITY"));

check("slug", firstTxFlagTool.slug === "x402-first-tx-flag");
check("desc slug", firstTxFlagTool.description.includes("x402-first-tx-flag"));
check("desc <= 500", firstTxFlagTool.description.length <= 500);
check("price", firstTxFlagTool.priceAtomic === 2000);
check("determinism", JSON.stringify(computeFlagProfile({ payments_made: 3, distinct_sellers: 2, wallet_age_days: 50, now: NOW })) === JSON.stringify(computeFlagProfile({ payments_made: 3, distinct_sellers: 2, wallet_age_days: 50, now: NOW })));
check("no network imports", !firstTxFlagTool.run.toString().includes("fetch"));
check("input required", firstTxFlagTool.validate({})?.error === "input_required");
check("bad json", firstTxFlagTool.validate({ input: "{nope" })?.error === "input_must_be_valid_json");
check("bad array", firstTxFlagTool.validate({ input: "[]" })?.error === "input_must_be_json_object");
check("bad payments", firstTxFlagTool.validate({ input: '{"payments_made":"lots"}' })?.error === "payments_made_must_be_number");
check("bad joined_at", firstTxFlagTool.validate({ input: '{"registry_joined_at":"soon"}' })?.error === "registry_joined_at_must_be_iso_date_or_null");
check("bad now", firstTxFlagTool.validate({ input: '{"now":"yesterday"}' })?.error === "now_must_be_iso_date");
check("validate ok", firstTxFlagTool.validate({ input: '{"payments_made":1}' })?.ok === true);

const run1 = await firstTxFlagTool.run({ input: JSON.stringify({ registry_joined_at: "2026-01-15T00:00:00Z", payments_made: 24, distinct_sellers: 6, wallet_age_days: 210, now: NOW }) });
check("run veteran", run1.ok && run1.result.verdict === "veteran");
check("run notes", !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note && !!run1.result.headline && !!run1.result.action);
check("run kya note", run1.result.source_note.includes("rookie-with-wallet"));
const run2 = await firstTxFlagTool.run({ input: JSON.stringify({ payments_made: 0, wallet_age_days: 500, now: NOW }) });
check("run rookie", run2.result.verdict === "rookie" && run2.result.flags.includes("ROOKIE_WITH_WALLET"));
const run3 = await firstTxFlagTool.run({ input: "{}" });
check("run unknown", run3.result.verdict === "unknown");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
