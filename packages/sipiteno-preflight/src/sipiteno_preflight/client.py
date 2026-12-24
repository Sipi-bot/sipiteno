from __future__ import annotations

import base64
import json
import os
from typing import Any, Callable, Mapping
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from .ed25519 import verify as ed25519_verify

DEFAULT_BASE_URL = "https://sipiteno.com"

Fetch = Callable[[str, Mapping[str, str]], tuple[int, Any]]


class SipitenoError(RuntimeError):
    def __init__(self, message: str, status: int, body: Any):
        super().__init__(message)
        self.status = status
        self.body = body


def canonical_json(value: Any) -> str:
    if value is None or not isinstance(value, (dict, list)):
        return json.dumps(value, separators=(",", ":"), ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ",".join(canonical_json(item) for item in value) + "]"
    keys = sorted(value)
    return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + canonical_json(value[k]) for k in keys) + "}"


def score_from_verdict(verdict: Any, flags: Any) -> int:
    items = flags if isinstance(flags, list) else []
    v = str(verdict or "").lower()
    if v in {"allow", "pass"}:
        return max(80, 100 - len(items) * 4)
    if v == "warn":
        return max(50, 75 - len(items) * 5)
    if v in {"block", "fail"}:
        return max(10, 40 - len(items) * 5)
    return 0


def top_leaks(flags: Any, limit: int = 3) -> list[str]:
    if not isinstance(flags, list):
        return []
    return [str(flag) for flag in flags if flag][:limit]


def _headers(api_key: str | None, referrer: str | None) -> dict[str, str]:
    headers = {"Accept": "application/json", "User-Agent": "sipiteno-preflight/0.1.0"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
        headers["X-API-Key"] = api_key
    if referrer:
        headers["X-Sipi-Referral"] = referrer
        headers["X-Referrer"] = referrer
    return headers


def _use_preview(api_key: str | None, preview: bool | None) -> bool:
    if preview is True:
        return True
    if preview is False:
        return False
    return not api_key


def _stdlib_fetch(url: str, headers: Mapping[str, str]) -> tuple[int, Any]:
    req = Request(url, headers=dict(headers), method="GET")
    try:
        with urlopen(req, timeout=30) as res:
            raw = res.read().decode("utf-8")
            body = json.loads(raw) if raw else None
            return res.status, body
    except HTTPError as err:
        raw = err.read().decode("utf-8", errors="replace")
        try:
            body = json.loads(raw) if raw else None
        except json.JSONDecodeError:
            body = {"error": "invalid_json", "raw": raw[:200]}
        return err.code, body
    except URLError as err:
        raise SipitenoError(str(err.reason), 0, None) from err


def _httpx_fetch(url: str, headers: Mapping[str, str]) -> tuple[int, Any]:
    import httpx  # optional extra

    res = httpx.get(url, headers=dict(headers), timeout=30.0)
    try:
        body = res.json()
    except Exception:
        body = {"error": "invalid_json", "raw": res.text[:200]}
    return res.status_code, body


def call_endpoint(
    path: str,
    params: Mapping[str, Any],
    *,
    api_key: str | None = None,
    referrer: str | None = None,
    base_url: str = DEFAULT_BASE_URL,
    fetch: Fetch | None = None,
    use_httpx: bool = False,
) -> dict[str, Any]:
    query = {k: v for k, v in params.items() if v is not None and v != ""}
    url = base_url.rstrip("/") + path
    if query:
        url += "?" + urlencode(query)
    headers = _headers(api_key, referrer)
    impl = fetch or (_httpx_fetch if use_httpx else _stdlib_fetch)
    status, body = impl(url, headers)
    if status < 200 or status >= 300:
        raise SipitenoError(f"Sipiteno {path} returned HTTP {status}", status, body)
    if not isinstance(body, dict):
        raise SipitenoError(f"Sipiteno {path} returned a non-object body", status, body)
    return body


def preflight(
    url: str,
    *,
    api_key: str | None = None,
    referrer: str | None = None,
    preview: bool | None = None,
    base_url: str = DEFAULT_BASE_URL,
    fetch: Fetch | None = None,
    max_usd: float | None = None,
    method: str | None = None,
    use_httpx: bool = False,
) -> dict[str, Any]:
    preview_mode = _use_preview(api_key, preview)
    path = "/api/x402/preflight-preview" if preview_mode else "/api/x402/preflight"
    return call_endpoint(
        path,
        {"url": url, "max_usd": max_usd, "method": method},
        api_key=None if preview_mode else api_key,
        referrer=referrer,
        base_url=base_url,
        fetch=fetch,
        use_httpx=use_httpx,
    )


def sanctions_screen(name: str, **kwargs: Any) -> dict[str, Any]:
    preview_mode = _use_preview(kwargs.get("api_key"), kwargs.get("preview"))
    path = "/api/x402/sanctions-screen-preview" if preview_mode else "/api/x402/sanctions-screen"
    return call_endpoint(path, {"name": name}, **_client_kwargs(kwargs, preview_mode))


def eu_vat_verify(vat: str, **kwargs: Any) -> dict[str, Any]:
    preview_mode = _use_preview(kwargs.get("api_key"), kwargs.get("preview"))
    path = "/api/x402/vat-check-preview" if preview_mode else "/api/x402/vat-check"
    return call_endpoint(path, {"vat": vat}, **_client_kwargs(kwargs, preview_mode))


def iban_check(iban: str, **kwargs: Any) -> dict[str, Any]:
    preview_mode = _use_preview(kwargs.get("api_key"), kwargs.get("preview"))
    path = "/api/x402/iban-check-preview" if preview_mode else "/api/x402/iban-check"
    return call_endpoint(path, {"iban": iban}, **_client_kwargs(kwargs, preview_mode))


def vendor_legal_audit(domain: str, **kwargs: Any) -> dict[str, Any]:
    preview_mode = _use_preview(kwargs.get("api_key"), kwargs.get("preview"))
    path = "/api/x402/vendor-legal-audit-preview" if preview_mode else "/api/x402/vendor-legal-audit"
    return call_endpoint(path, {"domain": domain}, **_client_kwargs(kwargs, preview_mode))


def _client_kwargs(kwargs: dict[str, Any], preview_mode: bool) -> dict[str, Any]:
    return {
        "api_key": None if preview_mode else kwargs.get("api_key"),
        "referrer": kwargs.get("referrer"),
        "base_url": kwargs.get("base_url") or DEFAULT_BASE_URL,
        "fetch": kwargs.get("fetch"),
        "use_httpx": bool(kwargs.get("use_httpx")),
    }


def _b64url_decode(data: str) -> bytes:
    pad = "=" * ((4 - len(data) % 4) % 4)
    return base64.urlsafe_b64decode(data + pad)


def verify_receipt(receipt: Mapping[str, Any] | None, public_key_jwk: Mapping[str, Any] | None) -> bool:
    if not isinstance(receipt, Mapping) or not isinstance(public_key_jwk, Mapping):
        return False
    sig = receipt.get("sig_b64")
    if not isinstance(sig, str) or not sig:
        return False
    if public_key_jwk.get("kty") != "OKP" or public_key_jwk.get("crv") != "Ed25519":
        return False
    x = public_key_jwk.get("x")
    if not isinstance(x, str):
        return False
    unsigned = {k: v for k, v in receipt.items() if k != "sig_b64"}
    try:
        public_key = _b64url_decode(x)
        signature = base64.b64decode(sig)
        return ed25519_verify(public_key, canonical_json(unsigned).encode("utf-8"), signature)
    except Exception:
        return False


def summarize_preflight(body: Mapping[str, Any]) -> dict[str, Any]:
    result = body.get("result") if isinstance(body.get("result"), dict) else body
    verdict = str(result.get("verdict") or body.get("decision") or "unknown")
    flags = result.get("flags", body.get("flags", []))
    score = score_from_verdict(verdict, flags)
    return {
        "verdict": verdict,
        "score": score,
        "leaks": top_leaks(flags),
        "pass": verdict in {"allow", "pass"},
    }


def env_api_key() -> str | None:
    value = os.environ.get("SIPITENO_API_KEY", "").strip()
    return value or None
