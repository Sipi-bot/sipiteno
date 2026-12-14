// x402-cooldown-jitter: should many agents retry at once, they
// stampede the endpoint and everyone gets 429. This tool spreads
// them out: it takes a base cooldown, a jitter strategy (full or
// equal) and the attempt number, and returns the wait range plus
// the deterministic slot for agent N. Offline arithmetic. Send
// base_s=, attempt=, jitter= (full|equal), agents=, agent_index=.
// $0.002 USDC on Base.
// Preview at /api/x402/x402-cooldown-jitter-preview.

export const cooldownJitterTool = {
  slug: "x402-cooldown-jitter",
  path: "/api/x402/x402-cooldown-jitter",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno Cooldown Jitter",
  tags: ["agents", "reliability", "scheduling"],
  description:
    "Cooldown with jitter for agent retry loops: base wait + jitter strategy (full/equal) + attempt number gives the wait range and a deterministic per-agent slot so a fleet does not stampede one endpoint. Offline arithmetic. Send base_s=, attempt=, jitter=, agents=, agent_index=. $0.002 USDC on Base. Preview at /api/x402/x402-cooldown-jitter-preview.",
  params: {
    base_s: { description: "base cooldown in seconds" },
    attempt: { description: "retry attempt number (1, 2, 3...), default 1" },
    jitter: { description: "jitter strategy: full or equal, default full" },
    agents: { description: "number of agents retrying, optional" },
    agent_index: { description: "this agent's index (0..agents-1), optional" },
  },
  required: ["base_s"],
  exampleQuery: { base_s: "30", attempt: "3", jitter: "full", agents: "10", agent_index: "4" },
  outputSchema: { type: "object", properties: { wait_min_s: { type: "number" }, "base_s": { "type": "number" }, "attempt": { "type": "number" }, "jitter": { "type": "string" }, "backoff_s": { "type": "number" }, "wait_max_s": { "type": "number" }, "agent_slot_s": { "type": "number" }, "action": { "type": "string" }, "money_note": { "type": "string" }, "fleet_note": { "type": "string" }, "money_fleet_note": { "type": "string" } } },
  outputExample: {
      "base_s": 30,
      "attempt": 3,
      "jitter": "full",
      "backoff_s": 120,
      "wait_min_s": 30,
      "wait_max_s": 120,
      "agent_slot_s": 66,
      "action": "sleep a random time in 30s..120s before retry 3; roll once, do not loop inside the window",
      "money_note": "retrying without jitter wastes paid calls: a herd of retries burns each call fee while most still get 429",
      "fleet_note": "with 10 agents, slot 4 waits 66s; the fleet spreads over 90.00s instead of hammering at once",
      "money_fleet_note": "10 agents at once = 10 paid attempts that mostly fail together; the slot plan turns that into 10 spaced attempts that mostly succeed"
    },
  validate(q) {
    const num = (v, d, lo, hi) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) return d;
      return n;
    };
    if (q?.base_s === undefined) return { ok: false, error: "base_s_required" };
    const jitter = ["full", "equal"].includes(String(q?.jitter || "full")) ? String(q?.jitter || "full") : "full";
    return { ok: true, value: {
      base_s: Math.max(0, num(q.base_s, 0, 0, 86400)),
      attempt: Math.max(1, Math.floor(num(q.attempt, 1, 1, 1000))),
      jitter,
      agents: Math.max(1, Math.floor(num(q?.agents, 0, 0, 100000))),
      agent_index: Math.max(0, Math.floor(num(q?.agent_index, 0, 0, 100000))),
    } };
  },
  async run(v) {
    const expo = Math.min(10, v.attempt - 1);
    const backoff = v.base_s * Math.pow(2, expo);
    let wait_min, wait_max, note;
    if (v.jitter === "full") {
      wait_min = v.base_s;
      wait_max = backoff;
      note = `full jitter: every agent rolls its own wait between ${v.base_s}s and ${Math.round(backoff)}s; retries spread out`;
    } else {
      wait_min = backoff / 2;
      wait_max = backoff;
      note = `equal jitter: wait between ${Math.round(wait_min * 100) / 100}s and ${Math.round(backoff)}s, centered on ${backoff}s`;
    }
    const round_s = Math.round(backoff * 100) / 100;
    const slot = v.agents > 1
      ? Math.round((wait_min + ((wait_max - wait_min) * ((v.agent_index % v.agents) / v.agents))) * 100) / 100
      : null;
    const fleet_note = v.agents > 1
      ? `with ${v.agents} agents, slot ${v.agent_index} waits ${slot}s; the fleet spreads over ${(wait_max - wait_min).toFixed(2)}s instead of hammering at once`
      : null;
    return { ok: true, result: {
      base_s: v.base_s,
      attempt: v.attempt,
      jitter: v.jitter,
      backoff_s: round_s,
      wait_min_s: Math.round(wait_min * 100) / 100,
      wait_max_s: Math.round(wait_max * 100) / 100,
      agent_slot_s: slot,
      action: v.jitter === "full"
        ? `sleep a random time in ${v.base_s}s..${round_s}s before retry ${v.attempt}; roll once, do not loop inside the window`
        : `sleep between ${Math.round(wait_min * 100) / 100}s and ${round_s}s before retry ${v.attempt}`,
      money_note: `retrying without jitter wastes paid calls: a herd of retries burns each call fee while most still get 429`,
      fleet_note,
      money_fleet_note: fleet_note
        ? `${v.agents} agents at once = ${v.agents} paid attempts that mostly fail together; the slot plan turns that into ${v.agents} spaced attempts that mostly succeed`
        : null,
    } };
  },
};
