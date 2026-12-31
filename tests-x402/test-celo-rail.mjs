// Celo rail (eip155:42220) gating + accept shape, mirrors test-bazaar-header.
// Run: node tests-x402/test-celo-rail.mjs
import handler, { TOOLS } from "../api/x402/[tool].mjs";
import { HEADER_B64_MAX, CELO_CHAIN, USDC_CELO, CELO_FACILITATOR, celoRailEnabled } from "../api/_lib/x402-paid.mjs";

const PAYTO = "0xD9F5d6c343cD83e1B35D5ae4039A1213cB9c3ef2";
const SLUGS = ["sanctions-screen", "vat-check"];

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? passes++ : fails++; };

function mkRes() {
  return {
    code: 0, h: {}, body: null,
    status(c) { this.code = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
    setHeader(k, v) { this.h[k.toLowerCase()] = v; },
  };
}

async function challenge402(slug, env) {
  const tool = TOOLS[slug];
  const res = mkRes();
  await handler(
    { method: tool.method === "POST" ? "POST" : "GET", headers: {}, query: { tool: slug } },
    res,
    { env: { SIPI_X402_PAY_TO_WALLET: PAYTO, ...env } },
  );
  return res;
}

// 1. Gating: no key -> rail absent, honest challenge
ok(celoRailEnabled({}) === false, "celoRailEnabled false without key");
ok(celoRailEnabled({ X402_CELO_API_KEY: "k" }) === true, "celoRailEnabled true with key");
for (const slug of SLUGS) {
  const res = await challenge402(slug, {});
  ok(res.code === 402, `${slug}: 402 without key`);
  const nets = res.body.accepts.map((a) => a.network);
  ok(nets.length === 2 && !nets.includes(CELO_CHAIN), `${slug}: no Celo accept without key`);
  ok(!/Celo facilitator/.test(res.body.howto), `${slug}: howto omits Celo without key`);
  ok(!(res.body.extensions.facilitators && res.body.extensions.facilitators.celo), `${slug}: facilitators.celo absent without key`);
  ok(res.body.accepts[0].network === "eip155:8453" && res.body.accepts[1].network === "eip155:56", `${slug}: Base+BSC order unchanged without key`);
}

// 2. With key: rail advertised, shape correct
for (const slug of SLUGS) {
  const res = await challenge402(slug, { X402_CELO_API_KEY: "test-key" });
  ok(res.code === 402, `${slug}: 402 with key`);
  const accepts = res.body.accepts;
  ok(accepts.length === 3, `${slug}: three accepts with key`);
  const celo = accepts[2];
  ok(celo && celo.network === CELO_CHAIN, `${slug}: accepts[2] is eip155:42220`);
  ok(celo && celo.asset === USDC_CELO, `${slug}: asset is Celo native USDC`);
  ok(celo && celo.amount === accepts[0].amount, `${slug}: Celo amount equals Base amount (both 6 decimals)`);
  ok(celo && celo.payTo === PAYTO, `${slug}: payTo unchanged`);
  ok(celo && celo.extra && celo.extra.name === "USDC" && celo.extra.version === "2", `${slug}: EIP-712 domain name/version`);
  ok(celo && !("assetTransferMethod" in (celo.extra || {})), `${slug}: no permit2 marker on EIP-3009 rail`);
  ok(/Celo facilitator/.test(res.body.howto) && /accepts\[2\]/.test(res.body.howto), `${slug}: howto documents Celo rail 3`);
  ok(/Rail 4: MPP Tempo/.test(res.body.howto), `${slug}: MPP renumbered to rail 4`);
  ok(res.body.extensions.facilitators && res.body.extensions.facilitators.celo === CELO_FACILITATOR, `${slug}: facilitators.celo set`);
  const b64 = String(res.h["payment-required"] || "");
  ok(b64.length > 0 && b64.length <= HEADER_B64_MAX, `${slug}: header ${b64.length} bytes <= ${HEADER_B64_MAX} with 3 rails`);
  const hdr = JSON.parse(Buffer.from(b64, "base64").toString());
  ok(hdr.accepts[2] && hdr.accepts[2].network === CELO_CHAIN, `${slug}: header carries Celo accept`);
  const bodyAccepts = res.body.accepts.map(({ description, ...accept }) => accept);
  ok(JSON.stringify(hdr.accepts.map(({ description, ...a }) => a)) === JSON.stringify(bodyAccepts), `${slug}: header accepts match body rails`);
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
