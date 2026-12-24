# sipiteno-preflight

Zero-dependency Python 3.9+ client for Sipiteno x402 preflight and compliance checks. Uses `urllib.request`. Optional extra: `httpx`.

## Install

```bash
pip install sipiteno-preflight
```

Publishing is documented in [PUBLISH.md](./PUBLISH.md). This repository does not publish the package.

## Usage

```python
from sipiteno_preflight import preflight, verify_receipt, summarize_preflight

preview = preflight("https://example.com/api", preview=True)
print(summarize_preflight(preview))

paid = preflight(
    "https://example.com/api",
    api_key="sipi_…",
    referrer="macaroon-network",
    preview=False,
)
ok = verify_receipt(paid.get("_receipt"), public_key_jwk)
```

Without `api_key`, `preview=True` calls `GET https://sipiteno.com/api/x402/preflight-preview`. A `sipi_` key is sent as `Authorization: Bearer` and `X-API-Key`.

## CLI

```bash
sipiteno-preflight https://example.com/api
SIPITENO_API_KEY=sipi_… sipiteno-preflight https://example.com/api
```

Prints pass/fail, a 0–100 score, and the top 3 leaks.

## Tests

```bash
python3 -m pytest
```
