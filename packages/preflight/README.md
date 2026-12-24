# @sipiteno/preflight

Zero-dependency Node 18+ client for Sipiteno x402 preflight and compliance checks.

## Install

```bash
npm install @sipiteno/preflight
```

Publishing is documented in [PUBLISH.md](./PUBLISH.md). This repository does not publish the package.

## Usage

```ts
import { preflight, verifyReceipt, summarizePreflight } from "@sipiteno/preflight";

const preview = await preflight("https://example.com/api", { preview: true });
console.log(summarizePreflight(preview));

const paid = await preflight("https://example.com/api", {
  apiKey: process.env.SIPITENO_API_KEY, // sipi_… card-rail key
  referrer: "macaroon-network",
  preview: false,
});

const ok = verifyReceipt(paid._receipt, publicKeyJwk);
```

Without `apiKey`, `preview: true` calls `GET https://sipiteno.com/api/x402/preflight-preview`. A `sipi_` key is sent as `Authorization: Bearer` (PR #9 card rail) and as `X-API-Key`.

Helpers: `sanctionsScreen`, `euVatVerify`, `ibanCheck`, `vendorLegalAudit`.

## CLI

```bash
npx @sipiteno/preflight https://example.com/api
SIPITENO_API_KEY=sipi_… npx @sipiteno/preflight https://example.com/api
```

Prints pass/fail, a 0–100 score, and the top 3 leaks.

## Tests

```bash
npm test
```
