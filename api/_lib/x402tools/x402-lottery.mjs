// x402-lottery: quick picks and exact jackpot odds for the
// big lotteries, all offline. Assistants asked for lottery
// numbers need real game rules, not generic random. Send
// game= one of powerball, megamillions, euromillions,
// lotto649, plus picks= how many lines (1-10, default 1).
// Odds mode: odds=true returns the exact jackpot probability
// with the combination math shown. Picks are random, odds are
// deterministic. Charged $0.002 USDC on Base.
// Preview at /api/x402/x402-lottery-preview.

export const lotteryTool = {
  slug: "x402-lottery",
  path: "/api/x402/x402-lottery",
  method: "GET",
  priceAtomic: 2000,
  priceLabel: "0.002",
  serviceName: "Sipiteno x402 Lottery",
  tags: ["fun", "data"],
  description:
    "Quick picks and exact jackpot odds for the big lotteries, all offline. Assistants asked for lottery numbers need real game rules, not generic random. Send game= powerball, megamillions, euromillions, lotto649, plus picks= how many lines 1-10 (default 1). Odds mode: odds=true returns the exact jackpot probability with the combination math shown. Picks are random, odds are deterministic. $0.002 USDC on Base. Preview at /api/x402/x402-lottery-preview.",
  params: {
    game: { description: "powerball | megamillions | euromillions | lotto649", example: "powerball" },
    picks: { description: "Lines to generate, 1-10", example: "3" },
    odds: { description: "true to return jackpot odds instead of picks", example: "true" },
  },
  required: ["game"],
  exampleQuery: { game: "powerball", picks: "2" },
  outputSchema: { type: "object", properties: { picks: { type: "array" }, "game": { "type": "string" } }, required: ["picks"] },
  outputExample: {
      "game": "powerball",
      "picks": [
        {
          "numbers": [
            7,
            17,
            37,
            38,
            42
          ],
          "special": 7
        },
        {
          "numbers": [
            1,
            5,
            22,
            31,
            32
          ],
          "special": 17
        }
      ]
    },
  validate(q) {
    const GAMES = {
      powerball: { n: 69, k: 5, special: 26 },
      megamillions: { n: 70, k: 5, special: 25 },
      euromillions: { n: 50, k: 5, special: 12 },
      lotto649: { n: 49, k: 6, special: 0 },
    };
    const game = String(q?.game ?? "").trim().toLowerCase().replace(/\s+/g, "");
    if (!GAMES[game]) return { ok: false, error: "bad_game" };
    const odds = ["true", "1", "yes"].includes(String(q?.odds ?? "").trim().toLowerCase());
    let picks = 1;
    if (!odds && q?.picks !== undefined && q?.picks !== "") {
      picks = Number(q.picks);
      if (!Number.isInteger(picks) || picks < 1 || picks > 10) return { ok: false, error: "bad_picks" };
    }
    return { ok: true, value: { game, cfg: GAMES[game], picks, odds } };
  },
  async run(v) {
    const comb = (n, k) => { let r = 1; for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1); return Math.round(r); };
    if (v.odds) {
      const c = comb(v.cfg.n, v.cfg.k);
      const total = v.cfg.special ? c * v.cfg.special : c;
      return { ok: true, result: { game: v.game, combinations: total, probability: `1 in ${total.toLocaleString("en-US")}`, math: `C(${v.cfg.n},${v.cfg.k})${v.cfg.special ? ` x ${v.cfg.special}` : ""} = ${total.toLocaleString("en-US")}` } };
    }
    const line = () => {
      const pool = new Set();
      while (pool.size < v.cfg.k) pool.add(1 + Math.floor(Math.random() * v.cfg.n));
      const nums = [...pool].sort((a, b) => a - b);
      const special = v.cfg.special ? 1 + Math.floor(Math.random() * v.cfg.special) : undefined;
      return special !== undefined ? { numbers: nums, special } : { numbers: nums };
    };
    const picks = Array.from({ length: v.picks }, line);
    return { ok: true, result: { game: v.game, picks } };
  },
};
