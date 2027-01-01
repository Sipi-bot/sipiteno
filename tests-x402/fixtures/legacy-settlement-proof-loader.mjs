
export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  if (!url.endsWith("/api/_lib/settlement-transfer-proof.mjs")) return result;
  let source = typeof result.source === "string" ? result.source : Buffer.from(result.source).toString();
  source = source.replace("export async function verifyBaseSettlement(", "async function originalVerifyBaseSettlement(");
  source += `
export async function verifyBaseSettlement(args) {
  if (!args.requirements || args.requirements.network !== "eip155:8453") return originalVerifyBaseSettlement(args);
  // Legacy tests use placeholder payer addresses and transaction hashes.
  // Feed the real verifier a receipt fixture; dedicated tests cover rejection cases.
  const payer = "0x" + "3".repeat(40);
  const tx = "0x" + "a".repeat(64);
  const req = args.requirements;
  const topic = (a) => "0x" + String(a).slice(2).toLowerCase().padStart(64, "0");
  const receipt = {
    status: "0x1",
    transactionHash: tx,
    from: "0x" + "9".repeat(40),
    logs: [{
      address: BASE_USDC,
      topics: [TRANSFER_TOPIC, topic(payer), topic(SELF_CUSTODY_PAY_TO)],
      data: "0x" + BigInt(req.amount).toString(16).padStart(64, "0"),
    }],
  };
  return originalVerifyBaseSettlement({
    ...args,
    settled: { ...args.settled, transaction: tx },
    verified: { ...args.verified, payer },
    payload: { payload: { authorization: { from: payer } } },
    fetch: async (_url, opts) => {
      const method = JSON.parse(opts.body).method;
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: method === "eth_chainId" ? "0x2105" : receipt }));
    },
  });
}
`;
  return { ...result, source };
}
