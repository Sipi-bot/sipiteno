
import { makeReviewFeed, gradeReviewFeed, REVIEW_FEED_VERSION, reviewFeedTool } from "/Users/sipi/sipiteno/api/_lib/x402tools/x402-review-feed.mjs";
let passed = 0, failed = 0;
const check = (n, c) => { c ? passed++ : (failed++, console.log("FAIL:", n)); };

const f1 = makeReviewFeed({ source: "https://a.com/reviews.json", coverage_days: 365, update_cadence_hours: 12, contact: "r@a.com" });
check("version", f1.version === "rf.v1");
check("coverage", f1.coverage_days === 365);
check("cadence", f1.update_cadence_hours === 12);
check("source", f1.source === "https://a.com/reviews.json");
check("binding", f1.binding === "seller_declared");

const g1 = gradeReviewFeed(f1);
check("ready", g1.verdict === "rf_ready");
check("score 100", g1.score === 100);
check("7 signals", g1.total === 7);
check("no fixes", g1.fixes.length === 0);

const g2 = gradeReviewFeed(null);
check("missing", g2.verdict === "rf_missing" && g2.score === 0);
check("present fix", g2.signals.block_present === false);

const g3 = gradeReviewFeed({ version: "rf.v1", coverage_days: 180, update_cadence_hours: 24, binding: "seller_declared" });
check("partial", g3.verdict === "rf_partial");
check("source false", g3.signals.source_given === false);
check("contact false", g3.signals.contact_given === false);

const g4 = gradeReviewFeed({ ...f1, coverage_days: 9000 });
check("insane coverage", g4.signals.coverage_sane === false);

const g5 = gradeReviewFeed({ ...f1, update_cadence_hours: 0 });
check("zero cadence", g5.signals.cadence_sane === false);

const g6 = gradeReviewFeed({ ...f1, source: "seller.example" });
check("non-url source", g6.signals.source_given === false);

const g7 = gradeReviewFeed({ ...f1, version: "v9" });
check("wrong version", g7.signals.version_declared === false);

const g8 = gradeReviewFeed(42);
check("non-object missing", g8.verdict === "rf_missing");

const def = makeReviewFeed({});
check("default coverage 180", def.coverage_days === 180);
check("default cadence 24", def.update_cadence_hours === 24);

check("REVIEW_FEED_VERSION", REVIEW_FEED_VERSION === "rf.v1");
check("slug", reviewFeedTool.slug === "x402-review-feed");
check("desc slug", reviewFeedTool.description.includes("x402-review-feed"));
check("desc <= 500", reviewFeedTool.description.length <= 500);
check("priceAtomic", reviewFeedTool.priceAtomic === 2000);
check("bad mode", reviewFeedTool.validate({ mode: "x" })?.error === "mode_must_be_make_or_check");
check("bad coverage", reviewFeedTool.validate({ coverage_days: 9999 })?.error === "coverage_out_of_range");
check("bad cadence", reviewFeedTool.validate({ update_cadence_hours: 0 })?.error === "cadence_out_of_range");
check("make ok", reviewFeedTool.validate({})?.ok === true);
check("check needs feed", reviewFeedTool.validate({ mode: "check" })?.error === "feed_required_for_check");
check("check ok", reviewFeedTool.validate({ mode: "check", feed: "{}" })?.ok === true);

const run1 = await reviewFeedTool.run({ mode: "make", source: "https://a.com/reviews.json", coverage_days: 365, contact: "r@a.com" });
check("make run", run1.ok && run1.result.feed.version === "rf.v1");
check("make self ready", run1.result.self_check.verdict === "rf_ready");
check("make notes", !!run1.result.headline && !!run1.result.action && !!run1.result.source_note && !!run1.result.context_note && !!run1.result.money_note);

const run2 = await reviewFeedTool.run({ mode: "check", feed: JSON.stringify(run1.result.feed) });
check("check ready", run2.result.verdict === "rf_ready");
const run3 = await reviewFeedTool.run({ mode: "check", feed: "{}" });
check("bare block missing", run3.result.verdict === "rf_missing");
const run4 = await reviewFeedTool.run({ mode: "check", feed: "junk" });
check("broken missing", run4.result.verdict === "rf_missing");

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
