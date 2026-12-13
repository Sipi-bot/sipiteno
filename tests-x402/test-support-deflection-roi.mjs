// tests-x402/test-support-deflection-roi.mjs — offline checks for x402-support-deflection-roi
import { deflectionRoi, deflectionVerdict, supportDeflectionRoiTool } from "../api/_lib/x402tools/x402-support-deflection-roi.mjs";

const base = {
  tickets_per_month: 800,
  human_cost_per_ticket_usd: 6,
  deflection_pct: 40,
  ai_cost_per_deflection_usd: 0.02,
  csat_drop_pct: 5,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", supportDeflectionRoiTool.slug === "x402-support-deflection-roi");
ok("path", supportDeflectionRoiTool.path === "/api/x402/x402-support-deflection-roi");
ok("method", supportDeflectionRoiTool.method === "GET");
ok("priceAtomic", supportDeflectionRoiTool.priceAtomic === 2000);
ok("priceLabel", supportDeflectionRoiTool.priceLabel === "0.002");
ok("serviceName", supportDeflectionRoiTool.serviceName === "Sipiteno Support Deflection ROI");
ok("tags", supportDeflectionRoiTool.tags.includes("agent-tools") && supportDeflectionRoiTool.tags.includes("microsaas-analog"));
ok("description length <= 500", supportDeflectionRoiTool.description.length <= 500);
ok("description has slug", supportDeflectionRoiTool.description.includes("x402-support-deflection-roi"));
ok("required three", supportDeflectionRoiTool.required.length === 3 && supportDeflectionRoiTool.required.includes("tickets_per_month") && supportDeflectionRoiTool.required.includes("human_cost_per_ticket_usd") && supportDeflectionRoiTool.required.includes("deflection_pct"));
ok("exampleQuery all strings", Object.values(supportDeflectionRoiTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing tickets", supportDeflectionRoiTool.validate({}).error === "TICKETS_PER_MONTH_REQUIRED");
ok("blank tickets", supportDeflectionRoiTool.validate({ tickets_per_month: " " }).error === "TICKETS_PER_MONTH_REQUIRED");
ok("tickets zero", supportDeflectionRoiTool.validate({ ...base, tickets_per_month: 0 }).error === "TICKETS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("tickets negative", supportDeflectionRoiTool.validate({ ...base, tickets_per_month: -3 }).error === "TICKETS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("tickets non-integer", supportDeflectionRoiTool.validate({ ...base, tickets_per_month: 10.5 }).error === "TICKETS_PER_MONTH_INVALID (INTEGER >= 1)");
ok("missing human cost", supportDeflectionRoiTool.validate({ tickets_per_month: "800" }).error === "HUMAN_COST_PER_TICKET_USD_REQUIRED");
ok("human cost zero", supportDeflectionRoiTool.validate({ ...base, human_cost_per_ticket_usd: 0 }).error === "HUMAN_COST_PER_TICKET_USD_INVALID (POSITIVE NUMBER)");
ok("human cost negative", supportDeflectionRoiTool.validate({ ...base, human_cost_per_ticket_usd: -6 }).error === "HUMAN_COST_PER_TICKET_USD_INVALID (POSITIVE NUMBER)");
ok("missing deflection_pct", supportDeflectionRoiTool.validate({ tickets_per_month: "800", human_cost_per_ticket_usd: "6" }).error === "DEFLECTION_PCT_REQUIRED");
ok("deflection over 100", supportDeflectionRoiTool.validate({ ...base, deflection_pct: 101 }).error === "DEFLECTION_PCT_INVALID (NUMBER 0-100)");
ok("deflection negative", supportDeflectionRoiTool.validate({ ...base, deflection_pct: -1 }).error === "DEFLECTION_PCT_INVALID (NUMBER 0-100)");
ok("ai cost negative", supportDeflectionRoiTool.validate({ ...base, ai_cost_per_deflection_usd: -0.01 }).error === "AI_COST_PER_DEFLECTION_USD_INVALID (NON-NEGATIVE NUMBER)");
ok("csat over 100", supportDeflectionRoiTool.validate({ ...base, csat_drop_pct: 120 }).error === "CSAT_DROP_PCT_INVALID (NUMBER 0-100)");
ok("valid passes", supportDeflectionRoiTool.validate(base).ok === true);
ok("strings coerced", supportDeflectionRoiTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.tickets_per_month === 800);

// defaults
const defaults = supportDeflectionRoiTool.validate({ tickets_per_month: "800", human_cost_per_ticket_usd: "6", deflection_pct: "40" }).value;
ok("default ai cost 0.01", defaults.ai_cost_per_deflection_usd === 0.01);
ok("default csat 0", defaults.csat_drop_pct === 0);

// hand fixture: 800*40% = 320 deflected; gross 1920; ai 6.40; csat 1920*5%*0.1 = 9.60; net 1904; roi 99.17 (scale_deflection)
const r = deflectionRoi(base);
ok("deflected_tickets 320", r.deflected_tickets === 320);
ok("gross_savings 1920", r.gross_savings_usd === 1920);
ok("ai_cost 6.40", r.ai_cost_usd === 6.4);
ok("csat_penalty 9.60", r.csat_penalty_usd === 9.6);
ok("net_monthly 1904", r.net_monthly_usd === 1904);
ok("roi_pct 99.17", r.roi_pct === 99.17);
ok("fixture verdict scale_deflection", r.verdict === "scale_deflection");
ok("headline mentions 99.17%", r.headline.includes("99.17% roi"));
ok("money_note human labor", r.money_note.includes("human labor") && r.money_note.includes("deflection funnel"));

// rounding: 333*50% = 166.5 -> 167 deflected; gross 167*6.5 = 1085.50; ai 167*0.01 = 1.67; net 1083.83; roi 99.85
const rounded = deflectionRoi({ tickets_per_month: 333, human_cost_per_ticket_usd: 6.5, deflection_pct: 50, ai_cost_per_deflection_usd: 0.01, csat_drop_pct: 0 });
ok("round deflected 167", rounded.deflected_tickets === 167);
ok("round gross 1085.50", rounded.gross_savings_usd === 1085.5);
ok("round ai 1.67", rounded.ai_cost_usd === 1.67);
ok("round net 1083.83", rounded.net_monthly_usd === 1083.83);
ok("round roi 99.85", rounded.roi_pct === 99.85);

// tune branch: 100 tickets, 100% deflected, gross 100, ai 50 -> net 50, roi 50 (tune_deflection)
const tune = deflectionRoi({ tickets_per_month: 100, human_cost_per_ticket_usd: 1, deflection_pct: 100, ai_cost_per_deflection_usd: 0.5, csat_drop_pct: 0 });
ok("tune net 50", tune.net_monthly_usd === 50);
ok("tune roi 50", tune.roi_pct === 50);
ok("tune verdict", tune.verdict === "tune_deflection");
ok("tune headline label", tune.headline.startsWith("tune_deflection:"));

// hold_human branch: ai 0.95/deflection -> net 5, roi 5
const hold = deflectionRoi({ tickets_per_month: 100, human_cost_per_ticket_usd: 1, deflection_pct: 100, ai_cost_per_deflection_usd: 0.95, csat_drop_pct: 0 });
ok("hold roi 5", hold.roi_pct === 5);
ok("hold verdict", hold.verdict === "hold_human");
ok("hold money_note dead economics", hold.money_note.includes("dead economics"));

// zero deflection: gross 0 -> roi -1 sentinel, hold_human
const zeroDeflect = deflectionRoi({ tickets_per_month: 500, human_cost_per_ticket_usd: 6, deflection_pct: 0, ai_cost_per_deflection_usd: 0.01, csat_drop_pct: 10 });
ok("zero deflection gross 0", zeroDeflect.gross_savings_usd === 0);
ok("roi -1 sentinel", zeroDeflect.roi_pct === -1);
ok("zero deflection verdict hold_human", zeroDeflect.verdict === "hold_human");
ok("zero deflection penalty 0", zeroDeflect.csat_penalty_usd === 0);
ok("sentinel is a number", typeof zeroDeflect.roi_pct === "number");

// boundaries
ok("roi 60 scale", deflectionVerdict(60) === "scale_deflection");
ok("roi 59.99 tune", deflectionVerdict(59.99) === "tune_deflection");
ok("roi 20 tune", deflectionVerdict(20) === "tune_deflection");
ok("roi 19.99 hold", deflectionVerdict(19.99) === "hold_human");
ok("roi -1 hold", deflectionVerdict(-1) === "hold_human");

// outputExample matches schema + live run on exampleQuery
const schemaKeys = Object.keys(supportDeflectionRoiTool.outputSchema.properties);
ok("outputExample keys match schema", schemaKeys.every((k) => k in supportDeflectionRoiTool.outputExample));
ok("outputExample numbers are numbers", ["deflected_tickets", "gross_savings_usd", "ai_cost_usd", "csat_penalty_usd", "net_monthly_usd", "roi_pct"].every((k) => typeof supportDeflectionRoiTool.outputExample[k] === "number"));
const exampleRun = await supportDeflectionRoiTool.run(supportDeflectionRoiTool.validate(supportDeflectionRoiTool.exampleQuery).value);
ok("example run matches outputExample", schemaKeys.every((k) => exampleRun[k] === supportDeflectionRoiTool.outputExample[k]));
ok("run output has all schema keys", schemaKeys.every((k) => k in exampleRun));
ok("action present", typeof exampleRun.action === "string" && exampleRun.action.length > 20);

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
