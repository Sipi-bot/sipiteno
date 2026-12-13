// tests-x402/test-email-blast-roi.mjs — offline checks for x402-email-blast-roi
import { emailBlastRoi, blastVerdict, emailBlastRoiTool } from "../api/_lib/x402tools/x402-email-blast-roi.mjs";

const base = {
  list_size: 5000,
  open_rate_pct: 22,
  click_rate_pct_of_opens: 8,
  revenue_per_click_usd: 12,
  send_cost_usd: 15,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", emailBlastRoiTool.slug === "x402-email-blast-roi");
ok("path", emailBlastRoiTool.path === "/api/x402/x402-email-blast-roi");
ok("priceAtomic", emailBlastRoiTool.priceAtomic === 2000);
ok("priceLabel", emailBlastRoiTool.priceLabel === "0.002");
ok("description length <= 500", emailBlastRoiTool.description.length <= 500);
ok("description has slug", emailBlastRoiTool.description.includes("x402-email-blast-roi"));
ok("required four", emailBlastRoiTool.required.length === 4 && emailBlastRoiTool.required.includes("list_size"));
ok("exampleQuery all strings", Object.values(emailBlastRoiTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing list_size", emailBlastRoiTool.validate({}).error === "LIST_SIZE_REQUIRED");
ok("blank list_size", emailBlastRoiTool.validate({ list_size: " " }).error === "LIST_SIZE_REQUIRED");
ok("list_size zero", emailBlastRoiTool.validate({ ...base, list_size: 0 }).error === "LIST_SIZE_INVALID (INTEGER >= 1)");
ok("list_size negative", emailBlastRoiTool.validate({ ...base, list_size: -3 }).error === "LIST_SIZE_INVALID (INTEGER >= 1)");
ok("list_size non-integer", emailBlastRoiTool.validate({ ...base, list_size: 1.5 }).error === "LIST_SIZE_INVALID (INTEGER >= 1)");
ok("missing open_rate", emailBlastRoiTool.validate({ list_size: 100 }).error === "OPEN_RATE_PCT_REQUIRED");
ok("open_rate negative", emailBlastRoiTool.validate({ ...base, open_rate_pct: -1 }).error === "OPEN_RATE_PCT_INVALID (0-100)");
ok("open_rate over 100", emailBlastRoiTool.validate({ ...base, open_rate_pct: 101 }).error === "OPEN_RATE_PCT_INVALID (0-100)");
ok("click_of_opens over 100", emailBlastRoiTool.validate({ ...base, click_rate_pct_of_opens: 120 }).error === "CLICK_RATE_PCT_OF_OPENS_INVALID (0-100)");
ok("rpc negative", emailBlastRoiTool.validate({ ...base, revenue_per_click_usd: -1 }).error === "REVENUE_PER_CLICK_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("send_cost negative", emailBlastRoiTool.validate({ ...base, send_cost_usd: -5 }).error === "SEND_COST_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("valid passes", emailBlastRoiTool.validate(base).ok === true);
ok("strings coerced", emailBlastRoiTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.list_size === 5000);

// defaults
const defaults = emailBlastRoiTool.validate({ list_size: "100", open_rate_pct: "10", click_rate_pct_of_opens: "10", revenue_per_click_usd: "1" }).value;
ok("default send_cost 15", defaults.send_cost_usd === 15);

// hand fixture: 5000*22% = 1100 opens; 1100*8% = 88 clicks; 88*12 = 1056 rev;
// profit 1041; roi 1041/1056*100 = 98.6; cpc 15/88 = 0.1705 (tune_list)
const r = emailBlastRoi(base);
ok("opens 1100", r.opens === 1100);
ok("clicks 88", r.clicks === 88);
ok("revenue 1056", r.revenue_usd === 1056);
ok("profit 1041", r.profit_usd === 1041);
ok("roi 98.6", r.roi_pct === 98.6);
ok("cpc 0.1705", r.cpc_effective_usd === 0.1705);
ok("fixture verdict tune_list", r.verdict === "tune_list");
ok("headline mentions 98.6%", r.headline.includes("98.6%"));
ok("money_note mentions send cost", r.money_note.includes("send cost"));

// scale_sends branch: bigger rpc pushes roi over 100
const scale = emailBlastRoi({ ...base, revenue_per_click_usd: 15 });
// revenue 1320, profit 1305, roi 98.86... -> r1 = 98.9, still under 100; push further
const scale2 = emailBlastRoi({ ...base, revenue_per_click_usd: 20 });
// revenue 1760, profit 1745, roi 99.147... still under; use cheaper send cost
const scaleOk = emailBlastRoi({ ...base, send_cost_usd: 1 });
// revenue 1056, profit 1055, roi 99.905... r1 = 99.9; still under. Use rpc 16
const scaleHit = emailBlastRoi({ ...base, revenue_per_click_usd: 16 });
// revenue 1408, profit 1393, roi 98.934... hmm
ok("scale branch helper", blastVerdict(50, 150) === "scale_sends" && blastVerdict(1, 99.9) === "tune_list");
ok("scale_sends live", emailBlastRoi({ list_size: 5000, open_rate_pct: 22, click_rate_pct_of_opens: 8, revenue_per_click_usd: 12, send_cost_usd: 0 }).verdict === "scale_sends");

// kill_segment branch: rpc zero -> revenue 0, profit negative
const kill = emailBlastRoi({ ...base, revenue_per_click_usd: 0 });
ok("kill revenue 0", kill.revenue_usd === 0);
ok("kill profit -15", kill.profit_usd === -15);
ok("kill roi -1 sentinel", kill.roi_pct === -1);
ok("kill verdict", kill.verdict === "kill_segment");
ok("kill cpc still computed", kill.cpc_effective_usd === 0.1705);

// zero list
const empty = emailBlastRoi({ list_size: 0, open_rate_pct: 0, click_rate_pct_of_opens: 0, revenue_per_click_usd: 0, send_cost_usd: 15 });
ok("empty-list opens 0", empty.opens === 0);
ok("empty-list clicks 0", empty.clicks === 0);
ok("empty-list cpc 0 when no clicks", empty.cpc_effective_usd === 0);
ok("empty-list roi -1", empty.roi_pct === -1);

// rounding: fractional opens/clicks round, revenue r2
const rounded = emailBlastRoi({ list_size: 101, open_rate_pct: 33, click_rate_pct_of_opens: 21, revenue_per_click_usd: 0.333, send_cost_usd: 2.5 });
ok("rounding opens 33", rounded.opens === Math.round(101 * 33 / 100));
ok("rounding clicks", rounded.clicks === Math.round(rounded.opens * 21 / 100));
ok("revenue r2", rounded.revenue_usd === Math.round(rounded.clicks * 0.333 * 100) / 100);
ok("cpc r4", rounded.cpc_effective_usd === Math.round(2.5 / rounded.clicks * 10000) / 10000);

// boundaries via helper
ok("profit 0 kills", blastVerdict(0, 100) === "kill_segment");
ok("profit negative kills", blastVerdict(-1, -100) === "kill_segment");
ok("roi exactly 100 scales", blastVerdict(10, 100) === "scale_sends");
ok("roi 99.9 tunes", blastVerdict(10, 99.9) === "tune_list");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(emailBlastRoiTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in emailBlastRoiTool.outputExample));
ok("outputExample numbers are numbers", ["opens", "clicks", "revenue_usd", "profit_usd", "roi_pct", "cpc_effective_usd"].every((k) => typeof emailBlastRoiTool.outputExample[k] === "number"));
const exampleRun = await emailBlastRoiTool.run(emailBlastRoiTool.validate(emailBlastRoiTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.filter((k) => k !== "money_note" && k !== "headline" && k !== "action").every((k) => exampleRun[k] === emailBlastRoiTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
