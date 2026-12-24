# n8n-nodes-sipiteno

n8n community node for Sipiteno preflight and compliance APIs.

## Operations

1. Preflight x402 Seller — `/api/x402/preflight` and `-preview`
2. Sanctions Screen — `/api/x402/sanctions-screen` and `-preview`
3. EU VAT Verify — `/api/x402/vat-check` and `-preview`
4. IBAN Check — `/api/x402/iban-check` and `-preview`
5. Vendor Legal Audit — `/api/x402/vendor-legal-audit` and `-preview`

Each item returns `{ decision, result, _receipt }`.

## Credentials

Optional **Sipiteno API** credential. Paste a `sipi_` key from the $29/$99 card rail (`https://sipiteno.com/pricing`). Leave it empty and keep **Free Preview** on to call the preview endpoints with zero credentials.

Paid compliance routes accept `Authorization: Bearer sipi_…`. Preflight itself stays on x402/MPP unless you use preview.

## Install in n8n (after publish)

```bash
npm install n8n-nodes-sipiteno
```

Or add the package name in n8n **Settings → Community Nodes**. Publishing steps: [PUBLISH.md](./PUBLISH.md). This repository does not publish the package.

## Tests

```bash
npm test
```
