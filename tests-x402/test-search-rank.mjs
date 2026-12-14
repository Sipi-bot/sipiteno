// Tests for x402-search-rank (tool #284). Offline grading + validation.
import assert from "node:assert";
import { searchRankTool, gradeRank } from "../api/_lib/x402tools/x402-search-rank.mjs";

let pass = 0;
let fail = 0;
const ok = (cond, name) => {
  if (cond) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}`);
  }
};

// 1-7: validation
ok(searchRankTool.validate({}).error === "url_or_slug_required", "missing both rejected");
ok(searchRankTool.validate({ slug: "x-y" }).error === "q_too_short", "missing query rejected");
ok(searchRankTool.validate({ slug: "x-y", q: "a" }).error === "q_too_short", "1-char query rejected");
ok(searchRankTool.validate({ slug: "x-y", q: "b".repeat(121) }).error === "q_too_long", "long query rejected");
ok(searchRankTool.validate({ url: "nope!!", q: "test query" }).error === "url_must_be_origin_or_endpoint", "garbage url rejected");
ok(searchRankTool.validate({ slug: "x-y", q: "weather api", limit: 3 }).error === "limit_out_of_range_5_to_25", "limit low");
ok(searchRankTool.validate({ slug: "x-y", q: "weather api", limit: 26 }).error === "limit_out_of_range_5_to_25", "limit high");
const good = searchRankTool.validate({ slug: "x-y", q: "weather api", limit: 15 });
ok(good.ok === true && good.value.limit === 15 && good.value.q === "weather api", "good input ok");

// grading
let g = gradeRank([{ source: "a", cutoff: 10, position: 1 }], 10);
ok(g.verdict === "findable_top" && g.best_position === 1, "position 1 -> findable_top");
g = gradeRank([{ source: "a", cutoff: 10, position: 3 }, { source: "b", cutoff: 10, position: null }], 10);
ok(g.verdict === "findable_top" && g.positions.length === 2, "top-3 in one, absent in other -> findable_top");
g = gradeRank([{ source: "a", cutoff: 10, position: 7 }, { source: "b", cutoff: 10, position: 9 }], 10);
ok(g.verdict === "findable" && g.best_position === 7, "both in window past 3 -> findable");
g = gradeRank([{ source: "a", cutoff: 10, position: null }], 10);
ok(g.verdict === "invisible" && g.best_position === null, "absent everywhere -> invisible");
g = gradeRank([{ source: "a", cutoff: 5, position: 8 }, { source: "b", cutoff: 5, position: 2 }], 5);
ok(g.verdict === "findable_top", "min across sources wins (2 <= 3)");
g = gradeRank([{ source: "a", cutoff: 10, position: null }, { source: "b", cutoff: 10, position: null }], 10);
ok(g.verdict === "invisible" && g.signals.length === 2, "two absent -> invisible with 2 signals");
g = gradeRank([], 10);
ok(g.verdict === "invisible", "no positions at all -> invisible");

// module shape
ok(searchRankTool.slug === "x402-search-rank" && searchRankTool.priceAtomic === 2000, "slug + price");
ok(searchRankTool.description.includes("x402-search-rank"), "slug in description");
ok(searchRankTool.description.length <= 500, `desc ${searchRankTool.description.length} <= 500`);
ok(JSON.stringify(searchRankTool.required) === JSON.stringify(["q"]), "q required");
ok(["findable_top", "findable", "buried", "invisible", "source_unavailable"].includes(searchRankTool.outputExample.verdict)
  && (searchRankTool.outputExample.best_position === null ? searchRankTool.outputExample.verdict === "invisible" : typeof searchRankTool.outputExample.best_position === "number"), "outputExample fits schema");

console.log(`${pass} pass, ${fail} fail`);
process.exit(fail === 0 ? 0 : 1);
