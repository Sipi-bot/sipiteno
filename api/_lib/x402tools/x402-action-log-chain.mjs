// x402-action-log-chain: tamper-evident hash chain over an agent's action list.
// The panel argument: agents cover their tracks in editable logs; an append-only
// chain makes any retroactive edit visible - change one past action and every
// later hash head changes with it. First call anchors a chain (chain_open);
// later calls pass prev_chain_head to continue (chain_continued). sha256,
// deterministic, no network.

import { createHash } from "node:crypto";

const HEX64 = /^[0-9a-f]{64}$/;

export function linkHash(prev, agentId, index, action) {
  return createHash("sha256").update(`${prev}|${agentId}|${index}|${action}`).digest("hex");
}

export function buildChain(v) {
  let prev = v.prev_chain_head || "0".repeat(64);
  const links = v.actions.map((action, i) => {
    const h = linkHash(prev, v.agent_id, i, action);
    prev = h;
    return { index: i, action, hash: h };
  });
  const chain_head = links.length ? links[links.length - 1].hash : prev;
  const verdict = v.prev_chain_head ? "chain_continued" : "chain_open";
  const copy = {
    chain_open: {
      money_note: "action log: an editable log can be rewritten after the fact - anchoring a hash chain now makes every later tamper visible without trusting the log",
      headline: "chain_open: anchor set - every future action extends this head, and no past action can be edited silently",
      action: "store this chain_head; pass it as prev_chain_head on the next call to extend the chain",
    },
    chain_continued: {
      money_note: "action log: the chain extends the anchored head - if anyone edits an old action, its hash and this head both change, so the tamper is provable",
      headline: "chain_continued: actions sealed under the anchored head - any retroactive edit breaks verification",
      action: "store this new chain_head and hand it to whoever audits the agent later",
    },
  };
  return {
    verdict,
    chain_head,
    link_count: links.length,
    links,
    money_note: copy[verdict].money_note,
    headline: copy[verdict].headline,
    action: copy[verdict].action,
  };
}

export const actionLogChainTool = {
  slug: "x402-action-log-chain",
  path: "/api/x402/x402-action-log-chain",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Action Log Chain",
  tags: ["agent-tools", "trust", "audit"],
  description:
    "x402 action log chain: Agents cover their tracks in editable logs. x402-action-log-chain seals an agent's action list into a sha256 hash chain: anchor once, extend by passing prev_chain_head, and any retroactive edit to a past action changes the head provably. Deterministic, no network, $0.002 on Base. Params: actions= (required, comma-separated, max 50), agent_id= (required), prev_chain_head= (optional, 64 hex).",
  params: {
    actions: { description: "comma-separated action strings, max 50, required" },
    agent_id: { description: "agent identifier, required" },
    prev_chain_head: { description: "previous chain head, 64 hex chars" },
  },
  required: ["actions", "agent_id"],
  exampleQuery: {
    actions: "read_inbox,draft_reply,pay_invoice_0x9c2f,send_reply",
    agent_id: "butler-01",
    prev_chain_head: "a3f1b2c4d5e6f7089a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f6071",
  },
  outputSchema: { type: "object", properties: { verdict: { type: "string" }, chain_head: { type: "string" }, link_count: { type: "number" }, links: { type: "array" }, "money_note": { "type": "string" }, "headline": { "type": "string" }, "action": { "type": "string" } }, required: ["verdict", "chain_head", "link_count"] },
  outputExample: {
      "verdict": "chain_continued",
      "chain_head": "0106e29a27acbe811dfa7a1b218ccfa9238910c78fdcc74f54f649b6d100357d",
      "link_count": 4,
      "links": [
        {
          "index": 0,
          "action": "read_inbox",
          "hash": "63209345253e3b499e2ed6a8d4801728abc88e7a5f4c122b3f22f266ec8ff795"
        },
        {
          "index": 1,
          "action": "draft_reply",
          "hash": "e281426f6adf44ac65a04218b2b5d5a4d50cb184b97e2d71ce660a6323bbd237"
        },
        {
          "index": 2,
          "action": "pay_invoice_0x9c2f",
          "hash": "9adbce45c858c1984838bef6f20887c506ffcf8094353d8aea70885701f9624d"
        },
        {
          "index": 3,
          "action": "send_reply",
          "hash": "0106e29a27acbe811dfa7a1b218ccfa9238910c78fdcc74f54f649b6d100357d"
        }
      ],
      "money_note": "action log: the chain extends the anchored head - if anyone edits an old action, its hash and this head both change, so the tamper is provable",
      "headline": "chain_continued: actions sealed under the anchored head - any retroactive edit breaks verification",
      "action": "store this new chain_head and hand it to whoever audits the agent later"
    },
  validate(q) {
    const actions_raw = q?.actions;
    if (actions_raw === undefined || String(actions_raw).trim() === "") return { ok: false, error: "ACTIONS_REQUIRED" };
    const actions = String(actions_raw).split(",").map((a) => a.trim()).filter((a) => a.length > 0);
    if (actions.length === 0) return { ok: false, error: "ACTIONS_REQUIRED" };
    if (actions.length > 50) return { ok: false, error: "ACTIONS_TOO_LONG (max 50 actions)" };
    for (const a of actions) {
      if (a.length > 200) return { ok: false, error: "ACTION_ITEM_INVALID (max 200 chars each)" };
    }
    if (q.agent_id === undefined || String(q.agent_id).trim() === "") return { ok: false, error: "AGENT_ID_REQUIRED" };
    if (String(q.agent_id).length > 100) return { ok: false, error: "AGENT_ID_INVALID (max 100 chars)" };
    const prev = q.prev_chain_head !== undefined && String(q.prev_chain_head).trim() !== "" ? String(q.prev_chain_head).trim().toLowerCase() : null;
    if (prev !== null && !HEX64.test(prev)) return { ok: false, error: "PREV_CHAIN_HEAD_INVALID (want 64 hex chars)" };
    return { ok: true, value: { actions, agent_id: String(q.agent_id).trim(), prev_chain_head: prev } };
  },
  async run(v) {
    if (!v || typeof v !== "object" || !Array.isArray(v.actions)) {
      const c = this.validate(v && typeof v === "object" ? v : {});
      if (!c.ok) return { ok: false, status: 400, error: c.error, hint: c.hint, note: "no payment was taken" };
      v = c.value;
    }
    return buildChain(v);
  },
};

export default actionLogChainTool;
