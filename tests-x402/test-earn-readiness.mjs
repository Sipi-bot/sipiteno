// tests-x402/test-earn-readiness.mjs — offline checks for x402-earn-readiness
import { earnFriction, earnMachineShare, earnVerdict, earnGrade, earnReadinessTool } from "../api/_lib/x402tools/x402-earn-readiness.mjs";

const base = {
  human_approvals_per_week: 1,
  key_provisioning_minutes_per_week: 0,
  supports_machine_manifest: 1,
  supports_auto_receipt: 1,
  supports_webhook_or_poll: 1,
  refund_sla_hours: 48,
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };

// module shape
ok("slug", earnReadinessTool.slug === "x402-earn-readiness");
ok("priceAtomic", earnReadinessTool.priceAtomic === 2000);
ok("priceLabel", earnReadinessTool.priceLabel === "0.002");
ok("description length", earnReadinessTool.description.length <= 450);
ok("description has slug", earnReadinessTool.description.includes("x402-earn-readiness"));
ok("required present", Array.isArray(earnReadinessTool.required) && earnReadinessTool.required.length === 5);
ok("exampleQuery all strings", Object.values(earnReadinessTool.exampleQuery).every((x) => typeof x === "string"));
ok("exampleQuery verdict is richest", earnReadinessTool.validate(earnReadinessTool.exampleQuery).ok && earnGrade(earnReadinessTool.validate(earnReadinessTool.exampleQuery).value).verdict === "earn_ready");

// validate errors (SCREAMING_SNAKE)
ok("missing approvals", earnReadinessTool.validate({ ...base, human_approvals_per_week: undefined }).error === "HUMAN_APPROVALS_PER_WEEK_INVALID (non-negative integer)");
ok("negative approvals", earnReadinessTool.validate({ ...base, human_approvals_per_week: -1 }).error === "HUMAN_APPROVALS_PER_WEEK_INVALID (non-negative integer)");
ok("non-integer approvals", earnReadinessTool.validate({ ...base, human_approvals_per_week: 1.5 }).error === "HUMAN_APPROVALS_PER_WEEK_INVALID (non-negative integer)");
ok("missing provisioning", earnReadinessTool.validate({ ...base, key_provisioning_minutes_per_week: undefined }).error === "KEY_PROVISIONING_MINUTES_PER_WEEK_INVALID (non-negative number)");
ok("negative provisioning", earnReadinessTool.validate({ ...base, key_provisioning_minutes_per_week: -10 }).error === "KEY_PROVISIONING_MINUTES_PER_WEEK_INVALID (non-negative number)");
ok("bad manifest flag", earnReadinessTool.validate({ ...base, supports_machine_manifest: 2 }).error === "SUPPORTS_MACHINE_MANIFEST_INVALID (0 or 1)");
ok("bad receipt flag", earnReadinessTool.validate({ ...base, supports_auto_receipt: "yes" }).error === "SUPPORTS_AUTO_RECEIPT_INVALID (0 or 1)");
ok("bad poll flag", earnReadinessTool.validate({ ...base, supports_webhook_or_poll: undefined }).error === "SUPPORTS_WEBHOOK_OR_POLL_INVALID (0 or 1)");
ok("negative sla", earnReadinessTool.validate({ ...base, refund_sla_hours: -5 }).error === "REFUND_SLA_HOURS_INVALID (non-negative number)");
ok("valid passes", earnReadinessTool.validate(base).ok === true);
ok("string coercion", earnReadinessTool.validate({ ...base, human_approvals_per_week: "2", key_provisioning_minutes_per_week: "30", refund_sla_hours: "48" }).value.human_approvals_per_week === 2);
ok("sla optional", earnReadinessTool.validate({ ...base, refund_sla_hours: undefined }).value.refund_sla_hours === undefined);

// pure helpers
ok("friction fixture", earnFriction({ human_approvals_per_week: 3, key_provisioning_minutes_per_week: 60 }) === 5.3);
ok("friction zero", earnFriction({ human_approvals_per_week: 0, key_provisioning_minutes_per_week: 0 }) === 0);
ok("friction example 0.3", earnFriction({ human_approvals_per_week: 1, key_provisioning_minutes_per_week: 0 }) === 0.3);
ok("machine share 100", earnMachineShare({ supports_machine_manifest: 1, supports_auto_receipt: 1, supports_webhook_or_poll: 1 }) === 100);
ok("machine share 67", earnMachineShare({ supports_machine_manifest: 1, supports_auto_receipt: 1, supports_webhook_or_poll: 0 }) === 67);
ok("machine share 0", earnMachineShare({}) === 0);

// verdict branches
ok("earn_ready", earnVerdict(base) === "earn_ready");
ok("3 flags but approvals>2 falls to else", earnVerdict({ ...base, human_approvals_per_week: 3 }) === "manual_loop");
ok("earn_partial two flags", earnVerdict({ ...base, supports_webhook_or_poll: 0 }) === "earn_partial");
ok("earn_partial one flag + approvals", earnVerdict({ ...base, supports_machine_manifest: 0, supports_auto_receipt: 0 }) === "manual_loop");
ok("manual_loop zero flags", earnVerdict({ ...base, supports_machine_manifest: 0, supports_auto_receipt: 0, supports_webhook_or_poll: 0 }) === "manual_loop");
ok("manual_loop 3 flags high approvals", earnVerdict({ ...base, human_approvals_per_week: 50 }) === "manual_loop");
ok("flags beat approvals for ready", earnVerdict({ ...base, human_approvals_per_week: 0 }) === "earn_ready");

// grade outputs
const g = earnGrade(base);
ok("grade verdict", g.verdict === "earn_ready");
ok("grade friction", g.friction_hours_per_month === 0.3);
ok("grade machine share", g.machine_share_pct === 100);
ok("ready gaps empty with sla", Array.isArray(g.gaps) && g.gaps.length === 0);
ok("ready advisory gap", earnGrade({ ...base, refund_sla_hours: undefined }).gaps.includes("refund_sla_hours"));
ok("partial gap named", earnGrade({ ...base, supports_auto_receipt: 0 }).gaps.includes("supports_auto_receipt"));
ok("all missing gaps named", earnGrade({ human_approvals_per_week: 0, key_provisioning_minutes_per_week: 0, supports_machine_manifest: 0, supports_auto_receipt: 0, supports_webhook_or_poll: 0 }).gaps.join(",") === "supports_machine_manifest,supports_auto_receipt,supports_webhook_or_poll");
ok("money_note string", typeof g.money_note === "string" && g.money_note.length > 0);
ok("headline starts verdict", g.headline.startsWith("earn_ready"));
ok("manual_loop friction", earnGrade({ human_approvals_per_week: 10, key_provisioning_minutes_per_week: 120, supports_machine_manifest: 0, supports_auto_receipt: 0, supports_webhook_or_poll: 0 }).friction_hours_per_month === 12);
ok("string fields", [g.money_note, g.headline, g.action].every((s) => typeof s === "string"));

// outputExample / outputSchema match
const schema = earnReadinessTool.outputSchema;
const ex = earnReadinessTool.outputExample;
ok("example keys in schema", Object.keys(ex).every((k) => schema.properties[k]));
ok("example types match schema", Object.entries(ex).every(([k, v]) => {
  const t = schema.properties[k].type;
  if (t === "string") return typeof v === "string";
  if (t === "number") return typeof v === "number" && !Number.isNaN(v);
  if (t === "array") return Array.isArray(v);
  return false;
}));
ok("example matches schema for exampleQuery", (() => {
  const v = earnReadinessTool.validate(earnReadinessTool.exampleQuery).value;
  const out = earnGrade(v);
  return Object.entries(ex).every(([k, want]) => JSON.stringify(out[k]) === JSON.stringify(want));
})());
ok("no null in example", Object.values(ex).every((v) => v !== null));
ok("required schema fields present", schema.required.every((k) => schema.properties[k]));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
