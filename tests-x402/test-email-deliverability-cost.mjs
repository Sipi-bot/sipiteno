// tests-x402/test-email-deliverability-cost.mjs — offline checks for x402-email-deliverability-cost
import {
  emailDeliverabilityCost,
  deliverabilityVerdict,
  emailDeliverabilityCostTool,
  CLEAN_RECOVERY,
  WARM_RECOVERY,
  LIST_CLEANING_USD_PER_EMAIL,
} from "../api/_lib/x402tools/x402-email-deliverability-cost.mjs";

const base = {
  emails_per_month: 50000,
  open_rate_pct: 18,
  spam_rate_pct: 12,
  revenue_per_email_usd: 0.25,
  dedicated_ip_cost_usd: 50,
  warmup_service_cost_usd: 30,
  open_rate_lift_pct: 10,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", emailDeliverabilityCostTool.slug === "x402-email-deliverability-cost");
ok("path", emailDeliverabilityCostTool.path === "/api/x402/x402-email-deliverability-cost");
ok("method", emailDeliverabilityCostTool.method === "GET");
ok("priceAtomic", emailDeliverabilityCostTool.priceAtomic === 2000);
ok("priceLabel", emailDeliverabilityCostTool.priceLabel === "0.002");
ok("serviceName", typeof emailDeliverabilityCostTool.serviceName === "string" && emailDeliverabilityCostTool.serviceName.length > 3);
ok("tags array", Array.isArray(emailDeliverabilityCostTool.tags) && emailDeliverabilityCostTool.tags.includes("agent-tools"));
ok("description length <= 500", emailDeliverabilityCostTool.description.length <= 500);
ok("description has slug", emailDeliverabilityCostTool.description.includes("x402-email-deliverability-cost"));
ok("description has all verdicts", ["fix_deliverability", "cheap_fixes_first", "accept_current"].every((v) => emailDeliverabilityCostTool.description.includes(v)));
ok("required trio", emailDeliverabilityCostTool.required.length === 3 && emailDeliverabilityCostTool.required.includes("emails_per_month") && emailDeliverabilityCostTool.required.includes("open_rate_pct") && emailDeliverabilityCostTool.required.includes("spam_rate_pct"));
ok("exampleQuery all strings", Object.values(emailDeliverabilityCostTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery has 7 params", Object.keys(emailDeliverabilityCostTool.exampleQuery).length === 7);
ok("params doc covers all inputs", ["emails_per_month", "open_rate_pct", "spam_rate_pct", "revenue_per_email_usd", "dedicated_ip_cost_usd", "warmup_service_cost_usd", "open_rate_lift_pct"].every((k) => k in emailDeliverabilityCostTool.params));
ok("constants sane", CLEAN_RECOVERY === 0.3 && WARM_RECOVERY === 0.6 && LIST_CLEANING_USD_PER_EMAIL === 0.003);

// validate errors
ok("missing emails", emailDeliverabilityCostTool.validate({}).error === "EMAILS_PER_MONTH_REQUIRED");
ok("blank emails", emailDeliverabilityCostTool.validate({ emails_per_month: " " }).error === "EMAILS_PER_MONTH_REQUIRED");
ok("emails zero", emailDeliverabilityCostTool.validate({ emails_per_month: 0 }).error === "EMAILS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("emails negative", emailDeliverabilityCostTool.validate({ emails_per_month: -10 }).error === "EMAILS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("emails non-integer", emailDeliverabilityCostTool.validate({ emails_per_month: 1.5 }).error === "EMAILS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing open", emailDeliverabilityCostTool.validate({ emails_per_month: 1000 }).error === "OPEN_RATE_PCT_REQUIRED");
ok("open negative", emailDeliverabilityCostTool.validate({ ...base, open_rate_pct: -1 }).error === "OPEN_RATE_PCT_INVALID (NUMBER 0..100)");
ok("open over 100", emailDeliverabilityCostTool.validate({ ...base, open_rate_pct: 101 }).error === "OPEN_RATE_PCT_INVALID (NUMBER 0..100)");
ok("missing spam", emailDeliverabilityCostTool.validate({ emails_per_month: 1000, open_rate_pct: 20 }).error === "SPAM_RATE_PCT_REQUIRED");
ok("spam negative", emailDeliverabilityCostTool.validate({ ...base, spam_rate_pct: -1 }).error === "SPAM_RATE_PCT_INVALID (NUMBER 0..100)");
ok("spam over 100", emailDeliverabilityCostTool.validate({ ...base, spam_rate_pct: 120 }).error === "SPAM_RATE_PCT_INVALID (NUMBER 0..100)");
ok("rev negative", emailDeliverabilityCostTool.validate({ ...base, revenue_per_email_usd: -0.1 }).error === "REVENUE_PER_EMAIL_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("ip cost negative", emailDeliverabilityCostTool.validate({ ...base, dedicated_ip_cost_usd: -1 }).error === "DEDICATED_IP_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("warmup cost negative", emailDeliverabilityCostTool.validate({ ...base, warmup_service_cost_usd: -1 }).error === "WARMUP_SERVICE_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("lift negative", emailDeliverabilityCostTool.validate({ ...base, open_rate_lift_pct: -5 }).error === "OPEN_RATE_LIFT_PCT_INVALID (NUMBER 0..100)");
ok("lift over 100", emailDeliverabilityCostTool.validate({ ...base, open_rate_lift_pct: 150 }).error === "OPEN_RATE_LIFT_PCT_INVALID (NUMBER 0..100)");
ok("valid passes", emailDeliverabilityCostTool.validate(base).ok === true);
ok("zero costs pass", emailDeliverabilityCostTool.validate({ ...base, dedicated_ip_cost_usd: 0, warmup_service_cost_usd: 0, revenue_per_email_usd: 0 }).ok === true);
ok("strings coerced", emailDeliverabilityCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.emails_per_month === 50000);

// defaults
const defaults = emailDeliverabilityCostTool.validate({ emails_per_month: "10000", open_rate_pct: "20", spam_rate_pct: "5" }).value;
ok("default rev 0.25", defaults.revenue_per_email_usd === 0.25);
ok("default ip 50", defaults.dedicated_ip_cost_usd === 50);
ok("default warmup 30", defaults.warmup_service_cost_usd === 30);
ok("default lift 10", defaults.open_rate_lift_pct === 10);

// hand fixture (exampleQuery): spam 6000, inbox 44000, opens 7920, revenue 1980;
// lost = 6000*18%*0.25 = 270; cleaning = 50000*0.003 = 150;
// cheap: spam 12*0.7=8.4 -> opens 45800*28%=12824 -> rev 3206, gain 1226, net 1076;
// warm: spam 12*0.4=4.8 -> opens 47600*28%=13328 -> rev 3332, gain 1352, net 80 -> 1272
const r = emailDeliverabilityCost(base);
ok("spam_emails 6000", r.spam_emails === 6000);
ok("inbox_emails 44000", r.inbox_emails === 44000);
ok("current_opens 7920", r.current_opens === 7920);
ok("current_revenue 1980", r.current_monthly_revenue === 1980);
ok("lost 270", r.monthly_lost_revenue === 270);
ok("cleaning cost 150", r.list_cleaning_cost === 150);
ok("cheap revenue gain 1226", r.cheap_revenue_gain === 1226);
ok("cheap net 1076", r.cheap_net_gain === 1076);
ok("ip+warmup cost 80", r.dedicated_warmup_cost === 80);
ok("warm revenue gain 1352", r.warm_revenue_gain === 1352);
ok("warm net 1272", r.warm_net_gain === 1272);
ok("best net 1272", r.best_net_gain === 1272);
ok("fixture verdict fix_deliverability", r.verdict === "fix_deliverability");
ok("headline has 270.00", r.headline.includes("270.00"));
ok("headline has 1272.00", r.headline.includes("1272.00"));
ok("headline has verdict prefix", r.headline.startsWith("fix_deliverability:"));
ok("fix money_note flat-cost", r.money_note.includes("flat-cost fix wins"));
ok("fix action mentions warmup", r.action.includes("warmup"));

// cheap_fixes_first branch: cleaning nets more than IP+warmup
// 9999 emails, open 22.5, spam 7.77, rev 0.317, ip 49.99, warm 29.95, lift 3.3
const rounding = emailDeliverabilityCost({ emails_per_month: 9999, open_rate_pct: 22.5, spam_rate_pct: 7.77, revenue_per_email_usd: 0.317, dedicated_ip_cost_usd: 49.99, warmup_service_cost_usd: 29.95, open_rate_lift_pct: 3.3 });
ok("rounding spam 776.92", rounding.spam_emails === 776.92);
ok("rounding inbox 9222.08", rounding.inbox_emails === 9222.08);
ok("rounding opens 2074.97", rounding.current_opens === 2074.97);
ok("rounding revenue 657.77", rounding.current_monthly_revenue === 657.77);
ok("rounding lost 55.41", rounding.monthly_lost_revenue === 55.41);
ok("rounding cleaning 30", rounding.list_cleaning_cost === 30);
ok("rounding cheap gain 115.53", rounding.cheap_revenue_gain === 115.53);
ok("rounding cheap net 85.53", rounding.cheap_net_gain === 85.53);
ok("rounding combo cost 79.94", rounding.dedicated_warmup_cost === 79.94);
ok("rounding warm gain 134.59", rounding.warm_revenue_gain === 134.59);
ok("rounding warm net 54.65", rounding.warm_net_gain === 54.65);
ok("rounding verdict cheap_fixes_first", rounding.verdict === "cheap_fixes_first");
ok("cheap headline has 85.53", rounding.headline.includes("85.53"));
ok("cheap money_note stale addresses", rounding.money_note.includes("stale addresses"));
ok("cheap action has re-measure", rounding.action.includes("re-measure"));

// accept_current branch: lost revenue smaller than any fix cost
const accept = emailDeliverabilityCost({ emails_per_month: 1000, open_rate_pct: 20, spam_rate_pct: 5, revenue_per_email_usd: 0.001, dedicated_ip_cost_usd: 50, warmup_service_cost_usd: 30, open_rate_lift_pct: 10 });
ok("accept lost 0.01", accept.monthly_lost_revenue === 0.01);
ok("accept cheap net -2.9", accept.cheap_net_gain === -2.9);
ok("accept warm net -79.9", accept.warm_net_gain === -79.9);
ok("accept best net -2.9", accept.best_net_gain === -2.9);
ok("accept verdict", accept.verdict === "accept_current");
ok("accept money_note bank the money", accept.money_note.includes("bank the money"));
ok("accept headline neither pays back", accept.headline.includes("neither pays back"));
const accept2 = emailDeliverabilityCost({ emails_per_month: 500, open_rate_pct: 40, spam_rate_pct: 3, revenue_per_email_usd: 0.05, dedicated_ip_cost_usd: 200, warmup_service_cost_usd: 120, open_rate_lift_pct: 5 });
ok("accept2 verdict accept_current", accept2.verdict === "accept_current");
ok("accept2 cheap net -0.19", accept2.cheap_net_gain === -0.19);
ok("accept2 warm net -318.58", accept2.warm_net_gain === -318.58);

// tie goes to the cheaper path: engineered exact net tie 232.5 vs 232.5
// 10000 emails, open 20, spam 10, rev 0.5, lift 5: cheap gain 262.5, warm gain 300;
// cleaning 30, combo cost 67.5 (ip 47.5 + warm 20) -> both nets 232.5 -> cheap_fixes_first
const tie = emailDeliverabilityCost({ emails_per_month: 10000, open_rate_pct: 20, spam_rate_pct: 10, revenue_per_email_usd: 0.5, dedicated_ip_cost_usd: 47.5, warmup_service_cost_usd: 20, open_rate_lift_pct: 5 });
ok("tie cheap net 232.5", tie.cheap_net_gain === 232.5);
ok("tie warm net 232.5", tie.warm_net_gain === 232.5);
ok("tie verdict cheap_fixes_first", tie.verdict === "cheap_fixes_first");

// verdict helper exact comparisons
ok("boundary warm just over cheap -> fix", deliverabilityVerdict(5, 5.01) === "fix_deliverability");
ok("boundary tie positive -> cheap", deliverabilityVerdict(5, 5) === "cheap_fixes_first");
ok("boundary warm positive cheap negative -> fix", deliverabilityVerdict(-2, 3) === "fix_deliverability");
ok("boundary both zero -> accept", deliverabilityVerdict(0, 0) === "accept_current");
ok("boundary warm zero -> accept when cheap negative", deliverabilityVerdict(-1, 0) === "accept_current");
ok("boundary cheap positive warm zero -> cheap", deliverabilityVerdict(0.5, 0) === "cheap_fixes_first");
ok("boundary both negative -> accept", deliverabilityVerdict(-5, -1) === "accept_current");
ok("boundary warm negative cheap positive -> cheap", deliverabilityVerdict(1, -1) === "cheap_fixes_first");

// edge spam rates
const noSpam = emailDeliverabilityCost({ ...base, spam_rate_pct: 0 });
ok("spam 0 -> lost 0", noSpam.monthly_lost_revenue === 0);
ok("spam 0 -> spam_emails 0", noSpam.spam_emails === 0);
ok("spam 0 -> inbox all", noSpam.inbox_emails === 50000);
ok("spam 0 -> current opens 9000", noSpam.current_opens === 9000);
ok("spam 0 -> lifts still positive", noSpam.cheap_net_gain > 0 && noSpam.warm_net_gain > 0);
const allSpam = emailDeliverabilityCost({ ...base, spam_rate_pct: 100 });
ok("spam 100 -> inbox 0", allSpam.inbox_emails === 0);
ok("spam 100 -> opens 0", allSpam.current_opens === 0);
ok("spam 100 -> revenue 0", allSpam.current_monthly_revenue === 0);
ok("spam 100 -> warm recovers 40% inbox", allSpam.warm_revenue_gain > 0);
ok("spam 100 verdict fix_deliverability", allSpam.verdict === "fix_deliverability");

// zero lift: fixes differ only by spam-rate cut
const noLift = emailDeliverabilityCost({ ...base, open_rate_lift_pct: 0 });
ok("no lift -> cheap gain 81", noLift.cheap_revenue_gain === 81);
ok("no lift -> cheap net -69", noLift.cheap_net_gain === -69);
ok("no lift -> warm gain 162", noLift.warm_revenue_gain === 162);
ok("no lift -> warm net 82", noLift.warm_net_gain === 82);
ok("no lift verdict fix", noLift.verdict === "fix_deliverability");

// open rate capped at 100 after lift
const capRun = emailDeliverabilityCost({ ...base, open_rate_pct: 98, open_rate_lift_pct: 10 });
ok("cap -> lost 1470", capRun.monthly_lost_revenue === 1470);
ok("cap -> cheap gain 670", capRun.cheap_revenue_gain === 670);
ok("cap -> cheap net 520", capRun.cheap_net_gain === 520);
ok("cap -> warm gain 1120", capRun.warm_revenue_gain === 1120);
ok("cap -> warm net 1040", capRun.warm_net_gain === 1040);
ok("cap -> best net 1040", capRun.best_net_gain === 1040);
ok("cap verdict fix", capRun.verdict === "fix_deliverability");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(emailDeliverabilityCostTool.outputSchema.properties);
ok("schema required == properties keys", JSON.stringify([...emailDeliverabilityCostTool.outputSchema.required].sort()) === JSON.stringify([...schemaKeys].sort()));
ok("outputExample keys match schema exactly", new Set(Object.keys(emailDeliverabilityCostTool.outputExample)).size === schemaKeys.length && schemaKeys.every((k) => k in emailDeliverabilityCostTool.outputExample));
ok("outputExample numbers are numbers", ["spam_emails", "inbox_emails", "current_opens", "current_monthly_revenue", "monthly_lost_revenue", "list_cleaning_cost", "cheap_revenue_gain", "cheap_net_gain", "dedicated_warmup_cost", "warm_revenue_gain", "warm_net_gain", "best_net_gain"].every((k) => typeof emailDeliverabilityCostTool.outputExample[k] === "number"));
const exampleRun = await emailDeliverabilityCostTool.run(emailDeliverabilityCostTool.validate(emailDeliverabilityCostTool.exampleQuery).value);
ok("example run matches outputExample numerics", ["spam_emails", "inbox_emails", "current_opens", "current_monthly_revenue", "monthly_lost_revenue", "list_cleaning_cost", "cheap_revenue_gain", "cheap_net_gain", "dedicated_warmup_cost", "warm_revenue_gain", "warm_net_gain", "best_net_gain", "verdict"].every((k) => exampleRun[k] === emailDeliverabilityCostTool.outputExample[k]));
ok("example run matches outputExample copy", ["money_note", "headline", "action"].every((k) => exampleRun[k] === emailDeliverabilityCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("run output has no extra keys", Object.keys(exampleRun).length === schemaKeys.length);
ok("money_note mentions prefix", exampleRun.money_note.startsWith("email deliverability cost:"));
ok("headline includes USD", exampleRun.headline.includes("USD"));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);
ok("money rounded 2dp", ["spam_emails", "inbox_emails", "current_opens", "current_monthly_revenue", "monthly_lost_revenue", "list_cleaning_cost", "cheap_revenue_gain", "cheap_net_gain", "dedicated_warmup_cost", "warm_revenue_gain", "warm_net_gain", "best_net_gain"].every((k) => Math.abs(exampleRun[k] * 100 - Math.round(exampleRun[k] * 100)) < 1e-9));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
