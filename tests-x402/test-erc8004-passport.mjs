// Tests for the ERC-8004 agent passport module: pure helpers, page render,
// JSON-LD, escaping, and one live on-chain read for our own registered agent.
import {
  parseAgentId,
  decodeOwner,
  padUint256,
  renderPassport,
  renderNotFound,
  REGISTRIES,
} from "../api/erc8004/agent/[id].mjs";

let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) { pass++; } else { fail++; console.log("FAIL", label); } };

// parseAgentId
ok(parseAgentId("19353") === 19353, "parse: plain id");
ok(parseAgentId(" 42 ") === 42, "parse: whitespace trimmed");
ok(parseAgentId("0") === null, "parse: zero rejected");
ok(parseAgentId("-1") === null, "parse: negative rejected");
ok(parseAgentId("abc") === null, "parse: non-number rejected");
ok(parseAgentId("1e13") === null, "parse: too big rejected");
ok(parseAgentId("") === null, "parse: empty rejected");

// decodeOwner
ok(decodeOwner("0x" + "0".repeat(64)) === null, "decode: zero owner -> null");
ok(decodeOwner("0x" + "ab".repeat(32)) === "0x" + "ab".repeat(20), "decode: last 20 bytes");
ok(decodeOwner("0x" + "cd".repeat(12)) === null, "decode: too short -> null");
ok(decodeOwner(null) === null, "decode: null -> null");
ok(decodeOwner("nothex") === null, "decode: missing 0x -> null");
ok(decodeOwner("0x" + "0".repeat(44) + "1a2b3c".repeat(7).slice(0, 40)) === "0x" + "1a2b3c".repeat(7).slice(0, 40), "decode: padded word keeps 20 bytes");

// padUint256
ok(padUint256(1) === "0x" + "0".repeat(63) + "1", "pad: one");
ok(padUint256("255").length === 66, "pad: 66 chars for 255");

// REGISTRIES
ok(REGISTRIES.base.identity.startsWith("0x8004"), "registry: base identity erc-8004 address");
ok(!!REGISTRIES.ethereum.rpc, "registry: ethereum rpc present");

// renderPassport
const html = renderPassport({
  id: 19353,
  chainKey: "base",
  owner: "0xabc000000000000000000000000000000000def1",
  intel: {
    name: "Test Agent",
    objective_signals: { reachable: true, payments_received: true, mcp_tool_count: 3, openapi_method_count: 0 },
  },
});
ok(html.includes("ERC-8004 Agent Passport #19353"), "render: title id");
ok(html.includes("monetized: live, speaking x402"), "render: monetized ladder");
ok(html.includes("0xabc00"), "render: owner present");
const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
ok(ldMatch && (() => { try { return JSON.parse(ldMatch[1]).identifier === "erc-8004:base:19353"; } catch { return false; } })(), "render: jsonld valid and parseable");
ok(html.includes("/api/x402/x402-agent-trust-ladder?agent_id=19353"), "render: trust cta");

const htmlNoIntel = renderPassport({ id: 5, chainKey: "base", owner: "0x" + "ab".repeat(20), intel: null });
ok(htmlNoIntel.includes("not_yet_indexed"), "render: not indexed branch");
ok(htmlNoIntel.includes("<div class=\"kv\"><b>Owner</b>"), "render: bare identity card");

// XSS in name
const htmlXss = renderPassport({ id: 5, chainKey: "base", owner: "0x" + "ab".repeat(20), intel: { name: '<script>x</script>', objective_signals: {} } });
ok(!htmlXss.includes("<script>x</script>") || htmlXss.includes("&lt;script&gt;"), "render: name escaped");

// 404 page
const nf = renderNotFound(999);
ok(nf.includes("noindex"), "404: noindex");

// live on-chain read of our own agent (registered 12 Dec, owner 0xF0c7...edbf)
const { handler } = await import("../api/erc8004/agent/[id].mjs").then((m) => ({ handler: m.default }));
let live = "";
const fakeRes = {
  setHeader() {},
  status(c) { this._c = c; return this; },
  send(b) { live = b; },
  end(b) { live = b; },
};
await handler({ url: "/api/erc8004/agent/1235480?chain=base" }, fakeRes);
ok(fakeRes._c === 200, `live: our agent 1235480 page renders (got ${fakeRes._c})`);
ok(live.includes("erc8004/agent/1235480"), "live: canonical url in page");
ok(/0x[0-9a-f]{40}/i.test(live.replace(/&[a-z]+;/g, "")), "live: owner hex present");

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
