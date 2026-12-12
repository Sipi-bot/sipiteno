// Tests for x402-directory-coverage (tool #280). Offline: grading + validation.
import assert from "node:assert";
import { directoryCoverageTool, gradeCoverage } from "../api/_lib/x402tools/x402-directory-coverage.mjs";

let pass = 0;
let fail = 0;
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}`);
  }
};

// 1-6: validation
ok(directoryCoverageTool.validate({}).error === "url_required", "missing url rejected");
ok(directoryCoverageTool.validate({ url: "garbage!!" }).error === "url_must_be_origin_or_endpoint", "garbage url rejected");
ok(directoryCoverageTool.validate({ url: "seller.example.com" }).ok === true, "bare host accepted");
ok(directoryCoverageTool.validate({ url: "https://seller.example.com/api/x" }).ok === true, "full url accepted");
ok(directoryCoverageTool.validate({ url: "https://xn--80a.xn--80a" }).ok === true, "punycode host parseable or not - still valid shape");
ok(directoryCoverageTool.slug === "x402-directory-coverage" && directoryCoverageTool.priceAtomic === 2000, "slug + price");

// 7-13: grading
ok(gradeCoverage([{ found: true, status: "ok" }, { found: true, status: "ok" }]).verdict === "wide_coverage", "all found -> wide");
ok(gradeCoverage([{ found: true, status: "ok" }, { found: false, status: "ok" }]).verdict === "partial_coverage", "some found -> partial");
ok(gradeCoverage([{ found: false, status: "ok" }, { found: false, status: "ok" }]).verdict === "invisible", "none found -> invisible");
const withUnreach = gradeCoverage([{ found: false, status: "unavailable" }, { found: true, status: "ok" }]);
ok(withUnreach.verdict === "wide_coverage" && withUnreach.checked === 1 && withUnreach.unreachable === 1, "the 1 reachable dir found -> wide; unreachable excluded from denominator");
ok(gradeCoverage([{ found: false, status: "unavailable" }, { found: false, status: "unavailable" }]).checked === 0, "all unreachable -> checked 0");
ok(gradeCoverage([{ found: false, status: "ok" }, { found: false, status: "ok" }]).found_count === 0, "found_count 0");
ok(gradeCoverage([{ found: true, status: "ok" }, { found: true, status: "ok" }]).found_count === 2, "found_count 2");

// 14-17: module shape
ok(directoryCoverageTool.description.includes("x402-directory-coverage"), "slug in description");
ok(directoryCoverageTool.description.length <= 500, `desc ${directoryCoverageTool.description.length} <= 500`);
ok(directoryCoverageTool.required.length === 1 && directoryCoverageTool.required[0] === "url", "required url only");
ok(directoryCoverageTool.checks === undefined, "no leaked internals");

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
