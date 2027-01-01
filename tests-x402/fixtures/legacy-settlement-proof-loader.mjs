
export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  if (!url.endsWith("/api/_lib/settlement-transfer-proof.mjs")) return result;
  let source = typeof result.source === "string" ? result.source : Buffer.from(result.source).toString();
  source = source.replace("export async function verifyBaseSettlement(", "async function originalVerifyBaseSettlement(")
  source = source.replace("export async function reserveReplaySlot(", "async function originalReserveReplaySlot(")
  source = source.replace("export async function releaseReplaySlot(", "async function originalReleaseReplaySlot(")
  source = source.replace("export async function markReplayDelivered(", "async function originalMarkReplayDelivered(");
  source += `
const legacyUsed = new Set();
export async function reserveReplaySlot(args) {
  // Legacy tests predate the pre-settle reservation and use unreachable store mocks.
  // Dedicated settlement tests cover the real reservation.
  return { state: "skipped" };
}
export async function releaseReplaySlot() {}
export async function markReplayDelivered() {}
export async function verifyBaseSettlement(args) {
  if (!args.requirements || args.requirements.network !== "eip155:8453") return originalVerifyBaseSettlement(args);
  // Legacy tests use placeholder payer addresses and transaction hashes.
  // Feed the real verifier a receipt fixture; dedicated tests cover rejection cases.
  const payer = "0x" + "3".repeat(40);
  const tx = "0x" + (globalThis.crypto.randomUUID() + globalThis.crypto.randomUUID()).replaceAll("-", "");
  const req = args.requirements;
  const topic = (a) => "0x" + String(a).slice(2).toLowerCase().padStart(64, "0");
  const receipt = {
    status: "0x1",
    transactionHash: tx,
    from: "0x" + "9".repeat(40),
    logs: [{
      address: BASE_USDC,
      topics: [TRANSFER_TOPIC, topic(payer), topic(configuredPayTo(args.env || process.env))],
      data: "0x" + BigInt(req.amount).toString(16).padStart(64, "0"),
    }],
  };
  // Legacy database mocks predate settlement replay tracking.
  // Give these tests an isolated in-memory KV; dedicated tests cover the real stores.
  const sourceEnv = args.env || process.env;
  const legacyEnv = { ...sourceEnv };
  let legacyStorage = false;
  if (getBillingStore(sourceEnv)) {
    legacyStorage = true;
    for (const key of ["SOS_SUPABASE_URL", "SOS_SUPABASE_KEY", "SOS_DB_KEY", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]) delete legacyEnv[key];
    legacyEnv.KV_REST_API_URL = "https://legacy-settlement-kv.invalid";
    legacyEnv.KV_REST_API_TOKEN = "test-only";
  }
  return originalVerifyBaseSettlement({
    ...args,
    env: legacyEnv,
    settled: { ...args.settled, transaction: tx },
    verified: { ...args.verified, payer },
    payload: { payload: { authorization: { from: payer } } },
    fetch: async (_url, opts) => {
      if (legacyStorage && String(_url) === "https://legacy-settlement-kv.invalid") {
        const command = JSON.parse(opts.body);
        const used = legacyUsed.has(command[1]);
        legacyUsed.add(command[1]);
        return new Response(JSON.stringify({ result: used ? null : "OK" }));
      }
      if (!BASE_SETTLEMENT_RPCS.includes(String(_url))) return (args.fetch || globalThis.fetch)(_url, opts);
      const method = JSON.parse(opts.body).method;
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: method === "eth_chainId" ? "0x2105" : receipt }));
    },
  });
}
`;
  return { ...result, source };
}
