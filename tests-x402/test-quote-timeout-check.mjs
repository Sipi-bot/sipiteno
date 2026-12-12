import { quoteTimeoutTool as t } from "../api/_lib/x402tools/x402-quote-timeout-check.mjs";

let pass = 0, fail = 0;
function ok(name, cond) { if (cond) { pass++; } else { fail++; console.log("FAIL", name); } }
const err = (q) => t.validate(q);
const run = async (q) => (await t.run(t.validate(q).value)).result;

ok("valid", err({ max_timeout_seconds: "300", quoted_amount_usd: "0.003", signings_per_day: "20" }).ok === true);
ok("missing timeout", err({ quoted_amount_usd: "1", signings_per_day: "1" }).error === "max_timeout_seconds_required");
ok("missing amount", err({ max_timeout_seconds: "300", signings_per_day: "1" }).error === "quoted_amount_usd_required");
ok("missing signings", err({ max_timeout_seconds: "300", quoted_amount_usd: "1" }).error === "signings_per_day_required");
ok("zero timeout", err({ max_timeout_seconds: "0", quoted_amount_usd: "1", signings_per_day: "1" }).error === "max_timeout_seconds_invalid");
ok("negative amount", err({ max_timeout_seconds: "300", quoted_amount_usd: "-1", signings_per_day: "1" }).error === "quoted_amount_usd_invalid");
ok("non-integer signings", err({ max_timeout_seconds: "300", quoted_amount_usd: "1", signings_per_day: "2.5" }).error === "signings_per_day_invalid");
ok("zero signings", err({ max_timeout_seconds: "300", quoted_amount_usd: "1", signings_per_day: "0" }).error === "signings_per_day_invalid");

const short = await run({ max_timeout_seconds: "300", quoted_amount_usd: "0.003", signings_per_day: "50" });
ok("short verdict", short.verdict === "short_lived");
ok("short headline median", short.headline.includes("5 minutes"));
ok("short committed per day", short.committed_per_day_usd === 0.15);
ok("short committed month", short.committed_month_usd === 4.5);
ok("short money note", short.money_note.includes("$0.15"));
ok("short window hours", short.window_hours === 0.08);

const b900 = await run({ max_timeout_seconds: "900", quoted_amount_usd: "1", signings_per_day: "1" });
ok("900 is short", b900.verdict === "short_lived");
const b901 = await run({ max_timeout_seconds: "901", quoted_amount_usd: "1", signings_per_day: "1" });
ok("901 is extended", b901.verdict === "extended_window");

const ext = await run({ max_timeout_seconds: "43200", quoted_amount_usd: "0.01", signings_per_day: "10" });
ok("extended verdict", ext.verdict === "extended_window");
ok("extended hours", ext.window_hours === 12);
ok("extended headline multiplier", ext.headline.includes("48x"));

const b86400 = await run({ max_timeout_seconds: "86400", quoted_amount_usd: "1", signings_per_day: "1" });
ok("86400 is extended", b86400.verdict === "extended_window");
const b86401 = await run({ max_timeout_seconds: "86401", quoted_amount_usd: "1", signings_per_day: "1" });
ok("86401 is open", b86401.verdict === "open_authorization");

const open = await run({ max_timeout_seconds: "3196859", quoted_amount_usd: "0.05", signings_per_day: "20" });
ok("open verdict", open.verdict === "open_authorization");
ok("open days 37", open.window_days === 37.0007);
ok("open headline percentile", open.headline.includes("97th percentile"));
ok("open committed per day", open.committed_per_day_usd === 1);
ok("open committed month", open.committed_month_usd === 30);
ok("open action escrow", open.action.includes("escrow"));
ok("market sample listed", open.market.sample_listings === 90879);
ok("market share over day", open.market.share_over_1_day === 1.8);
ok("market longest", open.market.longest_timeout_seconds === 3196859);
ok("limits present", open.verdict_limits.short_lived_max_seconds === 900 && open.verdict_limits.extended_window_max_seconds === 86400);
ok("price fields", t.priceAtomic === 2000 && t.priceLabel === "0.002");
ok("slug/path", t.slug === "x402-quote-timeout-check" && t.path === "/api/x402/x402-quote-timeout-check");
ok("description length", t.description.length <= 500);

console.log(`${pass}/${pass + fail} pass`);
process.exit(fail ? 1 : 0);
