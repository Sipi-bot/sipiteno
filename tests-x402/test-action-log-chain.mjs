// tests-x402/test-action-log-chain.mjs — offline checks for x402-action-log-chain
import { createHash } from "node:crypto";
import { linkHash, buildChain, actionLogChainTool } from "../api/_lib/x402tools/x402-action-log-chain.mjs";

const base = {
  actions: ["read_inbox", "draft_reply", "pay_invoice_0x9c2f", "send_reply"],
  agent_id: "butler-01",
  prev_chain_head: "a3f1b2c4d5e6f7089a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f6071",
};
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log("FAIL:", name); } };
const sha = (s) => createHash("sha256").update(s).digest("hex");

// module shape
ok("slug", actionLogChainTool.slug === "x402-action-log-chain");
ok("priceAtomic", actionLogChainTool.priceAtomic === 2000);
ok("description length", actionLogChainTool.description.length <= 500);
ok("description has slug", actionLogChainTool.description.includes("x402-action-log-chain"));
ok("required", JSON.stringify(actionLogChainTool.required) === JSON.stringify(["actions", "agent_id"]));
ok("exampleQuery all strings", Object.values(actionLogChainTool.exampleQuery).every((x) => typeof x === "string"));

// validate errors
ok("missing actions", actionLogChainTool.validate({ ...base, actions: undefined }).error === "ACTIONS_REQUIRED");
ok("empty actions", actionLogChainTool.validate({ ...base, actions: "" }).error === "ACTIONS_REQUIRED");
ok("comma only", actionLogChainTool.validate({ ...base, actions: ",,," }).error === "ACTIONS_REQUIRED");
ok("too many", actionLogChainTool.validate({ ...base, actions: Array(51).fill("a").join(",") }).error === "ACTIONS_TOO_LONG (max 50 actions)");
ok("missing agent_id", actionLogChainTool.validate({ ...base, agent_id: " " }).error === "AGENT_ID_REQUIRED");
ok("bad prev head", actionLogChainTool.validate({ ...base, prev_chain_head: "xyz" }).error === "PREV_CHAIN_HEAD_INVALID (want 64 hex chars)");
ok("valid passes", actionLogChainTool.validate(base).ok === true);
ok("no prev passes", actionLogChainTool.validate({ actions: "a,b", agent_id: "a1" }).ok === true);

// hash preimage correctness
const h0 = linkHash("a3f1", "butler-01", 0, "read_inbox");
ok("preimage hash", h0 === sha("a3f1|butler-01|0|read_inbox"));
ok("hash is 64 hex", /^[0-9a-f]{64}$/.test(h0));

// chain building
const cont = buildChain(actionLogChainTool.validate(base).value);
ok("verdict continued", cont.verdict === "chain_continued");
ok("link_count 4", cont.link_count === 4);
ok("chain head is last link", cont.chain_head === cont.links[3].hash);
ok("head not 64 zeros", cont.chain_head !== "0".repeat(64));
ok("links sequential", cont.links.every((l, i) => l.index === i));
ok("action preserved", cont.links[2].action === "pay_invoice_0x9c2f");
ok("chained off prev", cont.links[0].hash === linkHash(base.prev_chain_head, "butler-01", 0, "read_inbox"));

const open = buildChain({ actions: base.actions, agent_id: "butler-01", prev_chain_head: null });
ok("verdict open", open.verdict === "chain_open");
ok("open chains from 64 zeros", open.links[0].hash === linkHash("0".repeat(64), "butler-01", 0, "read_inbox"));

// determinism
const again = buildChain(actionLogChainTool.validate(base).value);
ok("deterministic", again.chain_head === cont.chain_head);

// edit sensitivity: change one middle action -> head changes
const tampered = buildChain(actionLogChainTool.validate({ ...base, actions: ["read_inbox", "draft_reply_EDITED", "pay_invoice_0x9c2f", "send_reply"] }).value);
ok("tamper changes head", tampered.chain_head !== cont.chain_head);
ok("tamper changes only later links", tampered.links[0].hash === cont.links[0].hash && tampered.links[1].hash !== cont.links[1].hash);

// boundary: 50 actions ok
ok("50 actions ok", actionLogChainTool.validate({ actions: Array(50).fill("x").join(","), agent_id: "a" }).ok === true);

// copy blocks
ok("money_note present", cont.money_note.includes("tamper"));
ok("headline format", cont.headline.startsWith("chain_"));

console.log(`${pass}/${pass + fail} pass, ${fail} failed`);
process.exit(fail ? 1 : 0);
