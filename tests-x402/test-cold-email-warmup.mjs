// tests-x402/test-cold-email-warmup.mjs — offline checks for x402-cold-email-warmup
import { coldEmailWarmup, warmupVerdict, coldEmailWarmupTool } from "../api/_lib/x402tools/x402-cold-email-warmup.mjs";

const base = {
  daily_volume_target: 400,
  current_daily_volume: 60,
  warmup_weeks: 3,
  reply_rate_pct: 2,
  bounce_risk_pct: 8,
  domain_cost_usd: 12,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", coldEmailWarmupTool.slug === "x402-cold-email-warmup");
ok("path", coldEmailWarmupTool.path === "/api/x402/x402-cold-email-warmup");
ok("priceAtomic", coldEmailWarmupTool.priceAtomic === 2000);
ok("priceLabel", coldEmailWarmupTool.priceLabel === "0.002");
ok("description length <= 500", coldEmailWarmupTool.description.length <= 500);
ok("description has slug", coldEmailWarmupTool.description.includes("x402-cold-email-warmup"));
ok("required has daily_volume_target", coldEmailWarmupTool.required.length === 1 && coldEmailWarmupTool.required[0] === "daily_volume_target");
ok("params map covers every key", Object.keys(coldEmailWarmupTool.params).length === 6 && ["daily_volume_target", "current_daily_volume", "warmup_weeks", "reply_rate_pct", "bounce_risk_pct", "domain_cost_usd"].every((k) => typeof coldEmailWarmupTool.params[k].description === "string"));
ok("exampleQuery all strings", Object.values(coldEmailWarmupTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing target", coldEmailWarmupTool.validate({}).error === "DAILY_VOLUME_TARGET_REQUIRED");
ok("blank target", coldEmailWarmupTool.validate({ daily_volume_target: " " }).error === "DAILY_VOLUME_TARGET_REQUIRED");
ok("target zero", coldEmailWarmupTool.validate({ ...base, daily_volume_target: 0 }).error === "DAILY_VOLUME_TARGET_INVALID (NUMBER >= 1)");
ok("target negative", coldEmailWarmupTool.validate({ ...base, daily_volume_target: -10 }).error === "DAILY_VOLUME_TARGET_INVALID (NUMBER >= 1)");
ok("target non-numeric", coldEmailWarmupTool.validate({ ...base, daily_volume_target: "abc" }).error === "DAILY_VOLUME_TARGET_INVALID (NUMBER >= 1)");
ok("current negative", coldEmailWarmupTool.validate({ ...base, current_daily_volume: -5 }).error === "CURRENT_DAILY_VOLUME_INVALID (NON-NEGATIVE NUMBER)");
ok("weeks zero", coldEmailWarmupTool.validate({ ...base, warmup_weeks: 0 }).error === "WARMUP_WEEKS_INVALID (NUMBER >= 1)");
ok("reply negative", coldEmailWarmupTool.validate({ ...base, reply_rate_pct: -1 }).error === "REPLY_RATE_PCT_INVALID (NON-NEGATIVE NUMBER)");
ok("bounce negative", coldEmailWarmupTool.validate({ ...base, bounce_risk_pct: -2 }).error === "BOUNCE_RISK_PCT_INVALID (NON-NEGATIVE NUMBER)");
ok("domain cost zero", coldEmailWarmupTool.validate({ ...base, domain_cost_usd: 0 }).error === "DOMAIN_COST_USD_INVALID (POSITIVE NUMBER)");
ok("valid passes", coldEmailWarmupTool.validate(base).ok === true);
ok("strings coerced", coldEmailWarmupTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.daily_volume_target === 400);

// defaults
const defaults = coldEmailWarmupTool.validate({ daily_volume_target: "200" }).value;
ok("default current 0", defaults.current_daily_volume === 0);
ok("default weeks 3", defaults.warmup_weeks === 3);
ok("default reply 2", defaults.reply_rate_pct === 2);
ok("default bounce 8", defaults.bounce_risk_pct === 8);
ok("default domain cost 12", defaults.domain_cost_usd === 12);

// hand fixture: 60 -> 400 at 20/week = 17 weeks; weeks 1-16 sum 80..380 = 3680,
// week 17 capped at 400 -> dailySum 4080 -> 28560 emails; 2% replies = 571.2;
// ceil(400/150) = 3 domains -> 2 extra * 12 = 24; bounce 8 >= 5 -> need_warmup
const r = coldEmailWarmup(base);
ok("safe_daily_volume_now 120", r.safe_daily_volume_now === 120);
ok("weeks_to_target 17", r.weeks_to_target === 17);
ok("emails_sent_during_warmup 28560", r.emails_sent_during_warmup === 28560);
ok("expected_replies 571.2", r.expected_replies_warmup_window === 571.2);
ok("warmed_domains_needed 3", r.warmed_domains_needed === 3);
ok("extra_domain_cost 24", r.extra_domain_cost === 24);
ok("fixture verdict need_warmup", r.verdict === "need_warmup");
ok("headline mentions weeks", r.headline.includes("17 weeks"));
ok("money_note ramp language", r.money_note.includes("20/week ramp"));
ok("action present", typeof r.action === "string" && r.action.includes("re-run"));

// 20/week ramp math from zero: 0 -> 100 target, 1 week banked -> safe 20,
// 5 weeks to target, weeks 20+40+60+80+100 = 300/day -> 2100 emails, 42 replies
const fromZero = coldEmailWarmup({ daily_volume_target: 100, current_daily_volume: 0, warmup_weeks: 1, reply_rate_pct: 2, bounce_risk_pct: 2, domain_cost_usd: 12 });
ok("from zero safe 20", fromZero.safe_daily_volume_now === 20);
ok("from zero weeks 5", fromZero.weeks_to_target === 5);
ok("from zero emails 2100", fromZero.emails_sent_during_warmup === 2100);
ok("from zero replies 42", fromZero.expected_replies_warmup_window === 42);
ok("from zero one domain no extra cost", fromZero.warmed_domains_needed === 1 && fromZero.extra_domain_cost === 0);

// rounding fixture: 100 -> 155, 4 weeks banked -> safe 180; 3 weeks to target;
// days 120+140+155 = 415 -> 2905 emails; 2% -> 58.1; ceil(155/150) = 2 -> 9.99 extra
const rounding = coldEmailWarmup({ daily_volume_target: 155, current_daily_volume: 100, warmup_weeks: 4, reply_rate_pct: 2, bounce_risk_pct: 3, domain_cost_usd: 9.99 });
ok("rounding safe 180", rounding.safe_daily_volume_now === 180);
ok("rounding weeks 3", rounding.weeks_to_target === 3);
ok("rounding emails 2905", rounding.emails_sent_during_warmup === 2905);
ok("rounding replies 58.1", rounding.expected_replies_warmup_window === 58.1);
ok("rounding domains 2", rounding.warmed_domains_needed === 2);
ok("rounding extra cost 9.99", rounding.extra_domain_cost === 9.99);

// domain cap 150: exactly 150 -> 1 domain, 151 -> 2, 300 -> 2, 301 -> 3
ok("cap 150 -> 1", coldEmailWarmup({ ...base, daily_volume_target: 150 }).warmed_domains_needed === 1);
ok("cap 151 -> 2", coldEmailWarmup({ ...base, daily_volume_target: 151 }).warmed_domains_needed === 2);
ok("cap 300 -> 2", coldEmailWarmup({ ...base, daily_volume_target: 300 }).warmed_domains_needed === 2);
ok("cap 301 -> 3", coldEmailWarmup({ ...base, daily_volume_target: 301 }).warmed_domains_needed === 3);

// verdict boundaries
ok("bounce exactly 5 is high -> need_warmup", warmupVerdict(60, 400, 5) === "need_warmup");
ok("bounce just under 5 not high -> split_volume", warmupVerdict(60, 400, 4.9) === "split_volume");
ok("need_warmup outranks split_volume", warmupVerdict(60, 400, 8) === "need_warmup" && warmupVerdict(60, 400, 8) !== "split_volume");
ok("need_warmup outranks ramp_ready", warmupVerdict(90, 100, 8) === "need_warmup");
ok("current == 0.8*target -> ramp_ready", warmupVerdict(160, 200, 2) === "ramp_ready");
ok("current just under 0.8*target -> ramp_in_progress", warmupVerdict(159.9, 200, 2) === "ramp_in_progress");
ok("target exactly 300 not split", warmupVerdict(100, 300, 2) === "ramp_in_progress");
ok("target 301 splits", warmupVerdict(350, 301, 2) === "split_volume");
ok("current >= target ramp_ready", warmupVerdict(200, 200, 2) === "ramp_ready");

// branch copy wiring
ok("split money_note cap language", coldEmailWarmup({ ...base, bounce_risk_pct: 2 }).money_note.includes("150/day"));
ok("ramp_ready money_note", coldEmailWarmup({ daily_volume_target: 100, current_daily_volume: 90, bounce_risk_pct: 2 }).money_note.includes("80 percent"));
ok("ramp_in_progress verdict reachable", coldEmailWarmup({ ...base, daily_volume_target: 155, current_daily_volume: 100, bounce_risk_pct: 3 }).verdict === "ramp_in_progress");
ok("already at target: no ramp emails", (() => { const x = coldEmailWarmup({ daily_volume_target: 100, current_daily_volume: 100, bounce_risk_pct: 2 }); return x.weeks_to_target === 0 && x.emails_sent_during_warmup === 0 && x.expected_replies_warmup_window === 0; })());

// outputExample matches schema + live run on exampleQuery (byte-identical)
const schemaKeys = Object.keys(coldEmailWarmupTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in coldEmailWarmupTool.outputExample));
ok("outputExample numbers are numbers", ["safe_daily_volume_now", "weeks_to_target", "emails_sent_during_warmup", "expected_replies_warmup_window", "warmed_domains_needed", "extra_domain_cost"].every((k) => typeof coldEmailWarmupTool.outputExample[k] === "number"));
const exampleRun = await coldEmailWarmupTool.run(coldEmailWarmupTool.validate(coldEmailWarmupTool.exampleQuery).value);
ok("example run byte-identical to outputExample", JSON.stringify(exampleRun) === JSON.stringify(coldEmailWarmupTool.outputExample));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
