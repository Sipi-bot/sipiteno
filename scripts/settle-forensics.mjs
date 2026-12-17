// Chunked forensics: walk back 5 x 500-block windows, list payer USDC transfers.
import { createPublicClient, http, formatUnits } from "viem";

const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const PAYER = "0xF0c793636277356DC2c12F215e770E415957edbf";
const pub = createPublicClient({ transport: http("https://base-rpc.publicnode.com") });
const head = await pub.getBlockNumber();
const all = [];
for (let i = 0; i < 5; i++) {
  const to = head - BigInt(i * 500);
  const from = to - 500n;
  const logs = await pub.getLogs({
    address: USDC_BASE,
    event: {
      type: "event",
      name: "Transfer",
      inputs: [
        { name: "from", type: "address", indexed: true },
        { name: "to", type: "address", indexed: true },
        { name: "value", type: "uint256", indexed: false },
      ],
    },
    args: { from: PAYER },
    fromBlock: from,
    toBlock: to,
  });
  all.push(...logs);
  await new Promise((r) => setTimeout(r, 400));
}
const seen = new Set();
const bal = await pub.readContract({
  address: USDC_BASE,
  abi: [{ name: "balanceOf", type: "function", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] }],
  args: [PAYER],
});
for (const l of all.sort((a, b) => (a.blockNumber < b.blockNumber ? -1 : 1))) {
  if (seen.has(l.transactionHash)) continue;
  seen.add(l.transactionHash);
  const b = await pub.getBlock({ blockNumber: l.blockNumber });
  const t = new Date(Number(b.timestamp) * 1000).toISOString();
  console.log(t, "tx", l.transactionHash, "value", formatUnits(l.args.value, 6));
}
console.log("unique txs:", seen.size, "| balance now:", formatUnits(bal, 6));
