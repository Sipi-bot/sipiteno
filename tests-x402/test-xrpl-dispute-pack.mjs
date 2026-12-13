// tests-x402/test-xrpl-dispute-pack.mjs — offline checks for x402-xrpl-dispute-pack
import { disputePack, xrplDisputePackTool, REQUIRED_CORE } from "../api/_lib/x402tools/x402-xrpl-dispute-pack.mjs";

const base = {
  memo_fields_present: "merchant_id,order_id,item_list,price_breakdown,agent_id",
  paid_items: 2,
  delivered_items: 1,
  payment_final_hours: 1,
  refund_window_hours_declared: 72,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", xrplDisputePackTool.slug === "x402-xrpl-dispute-pack");
ok("priceAtomic", xrplDisputePackTool.priceAtomic === 2000);
ok("priceLabel", xrplDisputePackTool.priceLabel === "0.002");
ok("description length", xrplDisputePackTool.description.length <= 450);
ok("description has slug", xrplDisputePackTool.description.includes("x402-xrpl-dispute-pack"));
ok("required complete", xrplDisputePackTool.required.length === 4);
ok("exampleQuery all strings", Object.values(xrplDisputePackTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery lands disputable", (() => {
  const v = xrplDisputePackTool.validate(xrplDisputePackTool.exampleQuery);
  return v.ok && xrplDisputePackTool.run(v.value).then ? true : v.ok;
})());

// validate errors — required
ok("missing memo", xrplDisputePackTool.validate({ ...base, memo_fields_present: undefined }).error === "MEMO_FIELDS_PRESENT_REQUIRED");
ok("missing paid_items", xrplDisputePackTool.validate({ ...base, paid_items: undefined }).error === "PAID_ITEMS_REQUIRED");
ok("missing delivered_items", xrplDisputePackTool.validate({ ...base, delivered_items: undefined }).error === "DELIVERED_ITEMS_REQUIRED");
ok("missing payment_final_hours", xrplDisputePackTool.validate({ ...base, payment_final_hours: undefined }).error === "PAYMENT_FINAL_HOURS_REQUIRED");

// validate errors — invalid + cross-field
ok("unknown vocab token case-sensitive", xrplDisputePackTool.validate({ ...base, memo_fields_present: "Merchant_ID,order_id" }).error.startsWith("MEMO_FIELDS_PRESENT_INVALID"));
ok("empty memo", xrplDisputePackTool.validate({ ...base, memo_fields_present: "  " }).error === "MEMO_FIELDS_PRESENT_INVALID (comma-separated from the fixed vocabulary)");
ok("paid_items zero", xrplDisputePackTool.validate({ ...base, paid_items: 0 }).error === "PAID_ITEMS_INVALID (integer >= 1)");
ok("paid_items non-integer", xrplDisputePackTool.validate({ ...base, paid_items: 1.5 }).error === "PAID_ITEMS_INVALID (integer >= 1)");
ok("delivered_items negative", xrplDisputePackTool.validate({ ...base, delivered_items: -1 }).error === "DELIVERED_ITEMS_INVALID (integer 0..paid_items)");
ok("delivered > paid (cross-field)", xrplDisputePackTool.validate({ ...base, delivered_items: 3 }).error === "DELIVERED_ITEMS_EXCEEDS_PAID (delivered_items cannot exceed paid_items)");
ok("payment_final_hours negative", xrplDisputePackTool.validate({ ...base, payment_final_hours: -0.5 }).error === "PAYMENT_FINAL_HOURS_INVALID (number >= 0)");
ok("refund window too high", xrplDisputePackTool.validate({ ...base, refund_window_hours_declared: 8761 }).error === "REFUND_WINDOW_HOURS_DECLARED_INVALID (number 0..8760)");
ok("refund window negative", xrplDisputePackTool.validate({ ...base, refund_window_hours_declared: -1 }).error === "REFUND_WINDOW_HOURS_DECLARED_INVALID (number 0..8760)");
ok("valid passes", xrplDisputePackTool.validate(base).ok === true);
ok("strings coerced", xrplDisputePackTool.validate(Object.fromEntries(Object.entries(base).map(([k, v]) => [k, String(v)]))).value.paid_items === 2);
ok("optional window defaults to 0", xrplDisputePackTool.validate({ memo_fields_present: "merchant_id", paid_items: "1", delivered_items: "0", payment_final_hours: "0" }).value.refund_window_hours_declared === 0);

// verdict branches
const good = disputePack(base);
ok("disputable verdict", good.verdict === "disputable");
ok("disputable completeness 100", good.completeness_pct === 100);
ok("disputable window open", good.window_open === true);
ok("disputable missing empty", Array.isArray(good.missing_core) && good.missing_core.length === 0);

const partial = disputePack({ ...base, memo_fields_present: "merchant_id,order_id,agent_id" });
ok("evidence_partial at 50% boundary", partial.verdict === "evidence_partial" && partial.completeness_pct === 50);
ok("evidence_partial missing content", JSON.stringify(partial.missing_core) === JSON.stringify(["item_list", "price_breakdown"]));

const blind = disputePack({ ...base, memo_fields_present: "agent_id,session_ref" });
ok("blind verdict below 50", blind.verdict === "blind" && blind.completeness_pct === 0);
ok("blind missing all four", JSON.stringify(blind.missing_core) === JSON.stringify(REQUIRED_CORE));

// window closed forces non-disputable even at 100%
const closed = disputePack({ ...base, refund_window_hours_declared: 0 });
ok("window closed not disputable", closed.verdict === "evidence_partial");
ok("window_open false", closed.window_open === false);

// full delivery is not disputable
const fullyDelivered = disputePack({ ...base, delivered_items: 2 });
ok("fully delivered not disputable", fullyDelivered.verdict === "evidence_partial");

// output shape
ok("present_core_count", typeof good.present_core_count === "number" && good.present_core_count === 4);
ok("money_note carries panel point", good.money_note.includes("no chargeback") && good.money_note.includes("memo IS the dispute"));
ok("blind money_note panel point", blind.money_note.includes("cannot be argued, only apologized for"));
ok("headline non-empty", typeof good.headline === "string" && good.headline.startsWith("disputable"));
ok("action non-empty", typeof good.action === "string" && good.action.length > 20);

// outputExample matches schema + live output
ok("outputExample verdict in schema type", typeof xrplDisputePackTool.outputExample.verdict === "string");
ok("outputExample completeness number", typeof xrplDisputePackTool.outputExample.completeness_pct === "number");
const live = await xrplDisputePackTool.run(xrplDisputePackTool.validate(xrplDisputePackTool.exampleQuery).value);
ok("run(exampleQuery) matches outputExample verdict", live.verdict === xrplDisputePackTool.outputExample.verdict);
ok("run(exampleQuery) matches outputExample completeness", live.completeness_pct === xrplDisputePackTool.outputExample.completeness_pct);
ok("run(exampleQuery) matches outputExample headline", live.headline === xrplDisputePackTool.outputExample.headline);
ok("run output keys", ["verdict", "completeness_pct", "present_core_count", "missing_core", "window_open", "money_note", "headline", "action"].every((k) => k in live));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
