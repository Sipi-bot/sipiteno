// tests-x402/test-bank-link-cost.mjs — offline checks
import { bankLinkCostTool } from "../api/_lib/x402tools/x402-bank-link-cost.mjs";

const t = bankLinkCostTool;
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

ok("slug", t.slug === "x402-bank-link-cost");
ok("path", t.path === "/api/x402/x402-bank-link-cost");
ok("priceAtomic 2000", t.priceAtomic === 2000);
ok("desc", t.description.includes("x402-bank-link-cost") && t.description.length <= 500 && t.description.endsWith("Deterministic math, no account, $0.002 on Base."));
ok("exampleQuery strings", Object.values(t.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery covers required", t.required.every((k) => t.exampleQuery[k] !== undefined));
ok("validate ok", t.validate(t.exampleQuery).ok === true);
const res = t.run(t.validate(t.exampleQuery).value);
ok("reauth extra 50", res.reauth_extra_links === 50);
ok("total links 550", res.total_links_month === 550);
ok("provider 330", res.provider_month_usd === 330);
ok("reauth tax 30", res.reauth_tax_month_usd === 30);
ok("manual 1250", res.manual_month_usd === 1250);
ok("savings 920", res.savings_month_usd === 920);
ok("keep_link verdict", res.verdict === "keep_link");
ok("formula_note", typeof res.formula_note === "string" && res.formula_note.includes("ops_usd_hour"));
// batch_links: share = r/(100+r); r=43 -> extra 215, provider 429, tax 129 > 128.7 (30%)
ok("batch_links verdict", t.run({ links_month: 500, price_per_link_usd: 0.6, reauth_rate_pct: 43, manual_minutes_per_link: 6, ops_usd_hour: 25 }).verdict === "batch_links");
// drop_link: tiny volume, cheap ops -> savings negative (manual 59.5 < provider 6.6... 10 links: provider 6.6, manual 10*1.19/60*15=2.975 -> drop)
ok("drop_link verdict", t.run({ links_month: 10, price_per_link_usd: 0.6, reauth_rate_pct: 10, manual_minutes_per_link: 1.19, ops_usd_hour: 15 }).verdict === "drop_link");
// boundary: 30% rate -> share 23.1% -> keep_link (integer rate cannot hit exactly 30% share)
ok("30% rate keeps share 23.1% -> keep_link", t.run({ links_month: 500, price_per_link_usd: 0.6, reauth_rate_pct: 30, manual_minutes_per_link: 6, ops_usd_hour: 25 }).verdict === "keep_link");
// just over 30%: 31% rate -> extra=155, provider=655*0.6=393, tax=93 -> 93/393=23.7%? no: tax=155*0.6=93, 0.3*393=117.9 -> keep. use 45%: extra=225, provider=725*0.6=435, tax=135 > 130.5 -> batch
ok("boundary just over 30% is batch_links", t.run({ links_month: 500, price_per_link_usd: 0.6, reauth_rate_pct: 45, manual_minutes_per_link: 6, ops_usd_hour: 25 }).verdict === "batch_links");
// boundary: savings exactly 0 -> drop (not <0), then tax 0 -> keep. manual = provider: 100 links, 0.6, 0% -> provider 60; manual: 100*m/60*ops=60 -> m=12, ops=30 -> 60. keep_link
ok("boundary exactly 0 savings is keep_link", t.run({ links_month: 100, price_per_link_usd: 0.6, reauth_rate_pct: 0, manual_minutes_per_link: 12, ops_usd_hour: 30 }).verdict === "keep_link");
// just below 0: manual 59.5 vs provider 60 -> drop (m=1.19 -> 100*1.19/60*30=59.5)
ok("boundary just under 0 is drop_link", t.run({ links_month: 100, price_per_link_usd: 0.6, reauth_rate_pct: 0, manual_minutes_per_link: 1.19, ops_usd_hour: 30 }).savings_month_usd < 0);
// zero volume: no division blowup
const zero = t.run({ links_month: 0, price_per_link_usd: 0, reauth_rate_pct: 0, manual_minutes_per_link: 0, ops_usd_hour: 0 });
ok("zero volume keep_link", zero.verdict === "keep_link" && zero.provider_month_usd === 0 && zero.savings_month_usd === 0);
ok("fractional manual minutes accepted", t.run({ links_month: 100, price_per_link_usd: 0, reauth_rate_pct: 0, manual_minutes_per_link: 7.5, ops_usd_hour: 20 }).manual_month_usd === 250);
ok("bad reauth 101 rejected", t.validate({ links_month: 1, price_per_link_usd: 1, reauth_rate_pct: 101, manual_minutes_per_link: 1, ops_usd_hour: 1 }).ok === false);
ok("fractional links rejected", t.validate({ links_month: 1.5, price_per_link_usd: 1, reauth_rate_pct: 0, manual_minutes_per_link: 1, ops_usd_hour: 1 }).ok === false);
ok("negative price rejected", t.validate({ links_month: 1, price_per_link_usd: -1, reauth_rate_pct: 0, manual_minutes_per_link: 1, ops_usd_hour: 1 }).ok === false);
ok("run throws on invalid", (() => { try { t.run({}); return false; } catch { return true; } })());
ok("no NaN", !JSON.stringify(res).includes("NaN"));
ok("example matches", JSON.stringify(t.outputExample) === JSON.stringify(res));

console.log(`PASS: ${pass} FAIL: ${fail}`);
if (fail > 0) process.exit(1);
