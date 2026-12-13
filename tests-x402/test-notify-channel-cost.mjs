// tests-x402/test-notify-channel-cost.mjs — offline checks for x402-notify-channel-cost
import { notifyChannelCost, channelVerdict, notifyChannelCostTool } from "../api/_lib/x402tools/x402-notify-channel-cost.mjs";

const base = {
  notifications_per_month: 50000,
  sms_share_pct: 30,
  sms_cost_usd: 0.0079,
  email_cost_usd: 0.0008,
  push_cost_usd: 0,
  shift_to_push_pct: 80,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", notifyChannelCostTool.slug === "x402-notify-channel-cost");
ok("priceAtomic", notifyChannelCostTool.priceAtomic === 2000);
ok("priceLabel", notifyChannelCostTool.priceLabel === "0.002");
ok("description length <= 500", notifyChannelCostTool.description.length <= 500);
ok("description has slug", notifyChannelCostTool.description.includes("x402-notify-channel-cost"));
ok("required three", notifyChannelCostTool.required.length === 3 && notifyChannelCostTool.required.includes("notifications_per_month") && notifyChannelCostTool.required.includes("sms_share_pct") && notifyChannelCostTool.required.includes("shift_to_push_pct"));
ok("exampleQuery all strings", Object.values(notifyChannelCostTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing n", notifyChannelCostTool.validate({}).error === "NOTIFICATIONS_PER_MONTH_REQUIRED");
ok("blank n", notifyChannelCostTool.validate({ notifications_per_month: " " }).error === "NOTIFICATIONS_PER_MONTH_REQUIRED");
ok("n zero", notifyChannelCostTool.validate({ ...base, notifications_per_month: 0 }).error === "NOTIFICATIONS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("n negative", notifyChannelCostTool.validate({ ...base, notifications_per_month: -3 }).error === "NOTIFICATIONS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("n non-integer", notifyChannelCostTool.validate({ ...base, notifications_per_month: 1.5 }).error === "NOTIFICATIONS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing sms_share", notifyChannelCostTool.validate({ ...base, sms_share_pct: undefined }).error === "SMS_SHARE_PCT_REQUIRED");
ok("sms_share > 100", notifyChannelCostTool.validate({ ...base, sms_share_pct: 120 }).error === "SMS_SHARE_PCT_INVALID (NUMBER 0-100)");
ok("sms_share negative", notifyChannelCostTool.validate({ ...base, sms_share_pct: -1 }).error === "SMS_SHARE_PCT_INVALID (NUMBER 0-100)");
ok("missing shift", notifyChannelCostTool.validate({ ...base, shift_to_push_pct: undefined }).error === "SHIFT_TO_PUSH_PCT_REQUIRED");
ok("shift > 100", notifyChannelCostTool.validate({ ...base, shift_to_push_pct: 101 }).error === "SHIFT_TO_PUSH_PCT_INVALID (NUMBER 0-100)");
ok("sms_cost negative", notifyChannelCostTool.validate({ ...base, sms_cost_usd: -0.01 }).error === "SMS_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("email_cost negative", notifyChannelCostTool.validate({ ...base, email_cost_usd: -0.001 }).error === "EMAIL_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("push_cost negative", notifyChannelCostTool.validate({ ...base, push_cost_usd: -1 }).error === "PUSH_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", notifyChannelCostTool.validate(base).ok === true);
ok("strings coerced", notifyChannelCostTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.notifications_per_month === 50000);

// defaults
const defaults = notifyChannelCostTool.validate({ notifications_per_month: "10", sms_share_pct: "50", shift_to_push_pct: "50" }).value;
ok("default sms_cost 0.0079", defaults.sms_cost_usd === 0.0079);
ok("default email_cost 0.0008", defaults.email_cost_usd === 0.0008);
ok("default push_cost 0", defaults.push_cost_usd === 0);

// hand fixture: 15000 SMS @0.0079 + 35000 other @0.0004 avg = 118.5 + 14 = 132.50;
// shift 80% -> 12000 SMS to push: 3000*0.0079 + 14 = 23.7 + 14 = 37.70;
// saving 94.80 -> 71.5% (shift_to_push)
const r = notifyChannelCost(base);
ok("sms_count 15000", r.sms_count === 15000);
ok("other_count 35000", r.other_count === 35000);
ok("shifted 12000", r.shifted === 12000);
ok("current_cost 132.50", r.current_cost === 132.5);
ok("new_cost 37.70", r.new_cost === 37.7);
ok("saving 94.80", r.saving === 94.8);
ok("saving_pct 71.5", r.saving_pct === 71.5);
ok("fixture verdict shift_to_push", r.verdict === "shift_to_push");
ok("headline mentions 71.5%", r.headline.includes("71.5%"));
ok("money_note dead capital", r.money_note.includes("dead capital") && r.money_note.includes("push"));

// verdict branches
ok("verdict >=50 shift_to_push", channelVerdict(50) === "shift_to_push");
ok("verdict 49.9 shift_urgent_only", channelVerdict(49.9) === "shift_urgent_only");
ok("verdict 15 shift_urgent_only", channelVerdict(15) === "shift_urgent_only");
ok("verdict 14.9 channel_fine", channelVerdict(14.9) === "channel_fine");

// shift_urgent_only branch: low shift share -> modest saving
// n=1000, sms 100%: 1000*0.0079=7.90; email 0.0008 -> avg_other 0.0004; shift 20% -> 200 to push
// new = 800*0.0079 + 14*... wait: 200*0 + 0*... other_count=0 -> new = 6.32; saving 1.58 -> 20%
const urgent = notifyChannelCost({ ...base, notifications_per_month: 1000, sms_share_pct: 100, shift_to_push_pct: 20 });
ok("urgent current 7.90", urgent.current_cost === 7.9);
ok("urgent new 6.32", urgent.new_cost === 6.32);
ok("urgent saving_pct 20", urgent.saving_pct === 20);
ok("urgent verdict shift_urgent_only", urgent.verdict === "shift_urgent_only");

// channel_fine branch: push already dominant / tiny saving
const fine = notifyChannelCost({ ...base, notifications_per_month: 1000, sms_share_pct: 5, shift_to_push_pct: 10 });
ok("fine verdict channel_fine", fine.verdict === "channel_fine");

// rounding: n not divisible cleanly
const ragged = notifyChannelCost({ ...base, notifications_per_month: 101, sms_share_pct: 33.3, shift_to_push_pct: 50 });
ok("ragged sms_count rounded", ragged.sms_count === Math.round(101 * 33.3 / 100));
ok("ragged shifted rounded", ragged.shifted === Math.round(ragged.sms_count * 50 / 100));
ok("ragged costs r2", [ragged.current_cost, ragged.new_cost, ragged.saving].every((x) => Math.abs(x - Math.round(x * 100) / 100) < 1e-9));
ok("ragged saving_pct r1", Math.round(ragged.saving_pct * 10) === ragged.saving_pct * 10);

// zero-ish edge: n=1, sms 0 -> all other channel, current 0.0004 -> r2 0 -> saving_pct 0
const tiny = notifyChannelCost({ ...base, notifications_per_month: 1, sms_share_pct: 0, shift_to_push_pct: 100 });
ok("tiny current 0", tiny.current_cost === 0);
ok("tiny saving_pct 0", tiny.saving_pct === 0);
ok("tiny verdict channel_fine", tiny.verdict === "channel_fine");

// shares > 100 must never reach compute via validate; compute stays pure
ok("validate blocks shares > 100", notifyChannelCostTool.validate({ ...base, sms_share_pct: "150", shift_to_push_pct: "150" }).ok === false);

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(notifyChannelCostTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in notifyChannelCostTool.outputExample));
ok("outputExample numbers are numbers", ["sms_count", "other_count", "shifted", "current_cost", "new_cost", "saving", "saving_pct"].every((k) => typeof notifyChannelCostTool.outputExample[k] === "number"));
const exampleRun = await notifyChannelCostTool.run(notifyChannelCostTool.validate(notifyChannelCostTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.filter((k) => k !== "money_note" && k !== "headline" && k !== "action").every((k) => exampleRun[k] === notifyChannelCostTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
