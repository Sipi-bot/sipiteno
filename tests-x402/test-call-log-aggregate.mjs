// Neon call_log guard: no-marker unpaid probes aggregate in memory and flush
// at most hourly; marker/payment/paid/error/health always log immediately.
// Run: node tests-x402/test-call-log-aggregate.mjs
import { logCall, logDecision, aggregateState, resetAggregateForTest } from "../api/_lib/call-log.mjs";
import { getSql } from "../api/_lib/pg.mjs";

let passes = 0, fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

// Decision matrix: attribution-bearing events are never aggregated.
ok(logDecision({ billed: "unpaid" }, null, false) === "aggregate", "no-marker unpaid aggregates");
ok(logDecision({ billed: "probe_invalid_params" }, null, false) === "aggregate", "no-marker probe aggregates");
ok(logDecision({ billed: "unpaid" }, "partner-1", false) === "log", "marker unpaid logs");
ok(logDecision({ billed: "unpaid" }, null, true) === "log", "payment-header unpaid logs");
ok(logDecision({ billed: "paid", tx_hash: "0x1" }, null, false) === "log", "paid logs");
ok(logDecision({ billed: "error" }, null, false) === "log", "error logs");
ok(logDecision({ billed: "health" }, null, false) === "log", "health logs");
ok(logDecision({ billed: "free" }, null, false) === "log", "free logs");

// Behaviour with a stubbed Supabase RPC: probes write nothing until flush.
const writes = [];
const fetchStub = async (url, opts) => {
  writes.push(JSON.parse(opts.body));
  return { ok: true, json: async () => ({ ok: true }) };
};
const env = { SOS_SUPABASE_URL: "https://stub.invalid", SOS_SUPABASE_KEY: "k", SOS_DB_KEY: "d", CALL_LOG_AGGREGATE_MS: "3600000" };
resetAggregateForTest();
const t0 = 1_700_000_000_000;
for (let i = 0; i < 50; i++) {
  await logCall({ route: "/api/x402/preflight", http_status: 402, billed: "unpaid" }, { env, fetch: fetchStub, now: t0 + i * 1000 });
}
ok(writes.length === 0, `50 no-marker probes wrote ${writes.length} rows`);
ok(aggregateState().count === 50, "aggregate count is 50");

// Marker event logs immediately and does not flush early.
await logCall({ route: "/api/x402/preflight", http_status: 402, billed: "unpaid", marker: "partner-1" }, { env, fetch: fetchStub, now: t0 + 60_000 });
ok(writes.length === 1 && writes[0].p_billed === "unpaid", "marker event wrote immediately");

// After the window, the next probe flushes one aggregate row with the count.
await logCall({ route: "/api/x402/preflight", http_status: 402, billed: "unpaid" }, { env, fetch: fetchStub, now: t0 + 3_600_001 });
const agg = writes.find((w) => w.p_billed === "unpaid_aggregate");
ok(Boolean(agg) && agg.p_amount === 50 && agg.p_route === "aggregate:unpaid-no-marker", "aggregate flushed once with count 50");
ok(aggregateState().count === 1, "new window counts the flushing probe");

// Neon client cache: same URL returns the identical client so ensureSchema
// runs once per instance instead of five DDL statements per logCall.
const a = getSql({ POSTGRES_URL: "postgres://u:p@host.invalid/db" });
const b = getSql({ POSTGRES_URL: "postgres://u:p@host.invalid/db" });
ok(a === b, "getSql caches client per URL");

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
