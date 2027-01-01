// Unit checks for gdpr-dsr-clock (GDPR data-subject-request statutory clock).
// Run: node tests-x402/test-gdpr-dsr-clock.mjs
import { gdprDsrClockTool as t } from "../api/_lib/x402tools/gdpr-dsr-clock.mjs";
let p = 0, f = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? p++ : f++; };

const ex = { dsr_type: "access", received_date: "2027-01-31", complexity: "true", reference_date: "2027-02-10" };

// validation
ok(t.validate(ex).ok === true, "valid input accepted");
ok(t.validate({ ...ex, dsr_type: undefined }).error === "dsr_type_required", "missing dsr_type rejected");
ok(t.validate({ ...ex, dsr_type: "complaint" }).error === "dsr_type_invalid", "unknown dsr_type rejected");
ok(t.validate({ ...ex, received_date: undefined }).error === "received_date_required", "missing received_date rejected");
ok(t.validate({ ...ex, received_date: "2027-13-01" }).error === "received_date_invalid", "month 13 rejected");
ok(t.validate({ ...ex, received_date: "not-a-date" }).error === "received_date_invalid", "non-ISO received_date rejected");
ok(t.validate({ ...ex, reference_date: "2027-02-30" }).error === "reference_date_invalid", "Feb 30 reference rejected");
for (const ty of ["access", "rectification", "erasure", "portability", "restriction", "objection"]) {
  ok(t.validate({ dsr_type: ty, received_date: "2027-01-05" }).ok === true, `dsr_type ${ty} accepted`);
}

// month-end clamp: Jan 31 + 1 month = Feb 28 (2027, non-leap)
let r = (await t.run(t.validate(ex).value)).result;
ok(r.statutory_deadline === "2027-02-28", "Jan 31 + 1 month clamps to 2027-02-28");
ok(r.extension_justified === true && r.extension_deadline === "2027-04-30", "complexity justifies extension to 2027-04-30 (3 months)");
ok(r.extension_notice_by === "2027-02-28", "extension notice due within the first month");
ok(r.days_remaining_statutory === 18 && r.days_remaining_extension === 79, "days remaining 18 statutory / 79 extension (ref 2027-02-10)");
ok(/Art 15/.test(r.article), "access maps to Art 15");
ok(/does NOT stop/.test(r.clock_stop_note), "complexity clock note keeps the clock running");

// leap year: 2028-01-31 + 1 month = 2028-02-29 (leap Feb 2028)
r = (await t.run(t.validate({ dsr_type: "erasure", received_date: "2028-01-31" }).value)).result;
ok(r.statutory_deadline === "2028-02-29", "leap year Feb 2028: Jan 31 + 1 month = 2028-02-29");
ok(r.extension_justified === false && r.extension_deadline === null, "no facts on file: no extension");

// id-verification-pending triggers the same justified extension + clock-stop note
r = (await t.run(t.validate({ dsr_type: "access", received_date: "2027-03-01", id_verification_pending: "true" }).value)).result;
ok(r.extension_justified === true && r.extension_deadline === "2027-06-01", "id-verification-pending extends to 2027-06-01");
ok(/running from receipt/.test(r.clock_stop_note) && /Identity verification/.test(r.clock_stop_note), "clock-stop note says the clock runs from receipt");

// simple mid-month case: 2027-01-15 -> 2027-02-15, no extension
r = (await t.run(t.validate({ dsr_type: "portability", received_date: "2027-01-15" }).value)).result;
ok(r.statutory_deadline === "2027-02-15" && r.extension_justified === false, "portability 2027-01-15 -> 2027-02-15, no extension");
ok(/Art 20/.test(r.article), "portability maps to Art 20");

// reference date after deadline: negative days remaining
r = (await t.run(t.validate({ dsr_type: "objection", received_date: "2027-01-01", reference_date: "2027-02-15" }).value)).result;
ok(r.statutory_deadline === "2027-02-01" && r.days_remaining_statutory === -14, "overdue reference gives -14 days remaining");
ok(/deadline already passed/.test(r.action), "overdue action text present");

// reference defaults to received date: 0 days remaining
r = (await t.run(t.validate({ dsr_type: "restriction", received_date: "2027-05-10" }).value)).result;
ok(r.reference_date === "2027-05-10" && r.days_remaining_statutory === 31, "reference defaults to received date, 31 days remaining");
ok(/Art 18/.test(r.article), "restriction maps to Art 18");

// price + identity
ok(t.priceAtomic === 50000 && t.priceLabel === "0.05", "price 50000 atomic = $0.05");
ok(t.method === "GET" && t.path === "/api/x402/gdpr-dsr-clock", "GET route /api/x402/gdpr-dsr-clock");
ok(t.description.length <= 500 && t.description.includes("gdpr-dsr-clock"), "description <= 500 chars and carries slug");

console.log(`\n${p} passed, ${f} failed`);
process.exit(f ? 1 : 0);
