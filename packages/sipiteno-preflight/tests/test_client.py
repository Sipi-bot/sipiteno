import json

from sipiteno_preflight.client import (
    canonical_json,
    eu_vat_verify,
    iban_check,
    preflight,
    sanctions_screen,
    score_from_verdict,
    summarize_preflight,
    vendor_legal_audit,
    verify_receipt,
)
from sipiteno_preflight.ed25519 import verify as ed25519_verify


def test_preflight_preview_without_key():
    calls = []

    def fetch(url, headers):
        calls.append((url, headers))
        return 200, {"preview": True, "result": {"verdict": "allow", "flags": []}}

    body = preflight("https://example.com/api", preview=True, fetch=fetch)
    assert "/api/x402/preflight-preview?" in calls[0][0]
    assert "Authorization" not in calls[0][1]
    assert summarize_preflight(body)["pass"] is True


def test_preflight_paid_sends_sipi_key():
    calls = []

    def fetch(url, headers):
        calls.append((url, headers))
        return 200, {"verdict": "warn", "flags": ["not_listed_in_coinbase_bazaar"]}

    preflight(
        "https://seller.example/pay",
        api_key="sipi_testkeyvalue0001",
        referrer="macaroon-network",
        preview=False,
        fetch=fetch,
    )
    assert "/api/x402/preflight?" in calls[0][0]
    assert calls[0][1]["Authorization"] == "Bearer sipi_testkeyvalue0001"
    assert calls[0][1]["X-API-Key"] == "sipi_testkeyvalue0001"
    assert calls[0][1]["X-Sipi-Referral"] == "macaroon-network"


def test_compliance_preview_paths():
    paths = []

    def fetch(url, headers):
        paths.append(url.split("?")[0].replace("https://sipiteno.com", ""))
        return 200, {"preview": True, "result": {"verdict": "allow"}}

    sanctions_screen("Ada Lovelace", preview=True, fetch=fetch)
    eu_vat_verify("IE6388047V", preview=True, fetch=fetch)
    iban_check("GB29NWBK60161331926819", preview=True, fetch=fetch)
    vendor_legal_audit("stripe.com", preview=True, fetch=fetch)
    assert paths == [
        "/api/x402/sanctions-screen-preview",
        "/api/x402/vat-check-preview",
        "/api/x402/iban-check-preview",
        "/api/x402/vendor-legal-audit-preview",
    ]


def test_verify_receipt_roundtrip_with_stdlib_verifier():
    # RFC 8032 test vector 1 (empty message)
    public_key = bytes.fromhex("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a")
    signature = bytes.fromhex(
        "e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e06522490155"
        "5fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b"
    )
    assert ed25519_verify(public_key, b"", signature) is True
    assert ed25519_verify(public_key, b"x", signature) is False

    jwk = {
        "kty": "OKP",
        "crv": "Ed25519",
        "x": "OClskGPj2bb9IwxQ-MIcpI-qmRLV4y3fhUU8ztLucxU",
    }
    receipt = {
        "decision": "pass",
        "endpoint": "/api/x402/preflight",
        "receipt_id": "rcpt_test",
        "sig_b64": "03rZA+klvjCZ7El4hziSaj6Y+K2zqXdbbmGj6iFwK5YraN3RtM0skLQaX1VeMRfMc/nBYvR5SOfdoXnXlPY1AA==",
    }
    assert verify_receipt(receipt, jwk) is True
    tampered = dict(receipt)
    tampered["decision"] = "fail"
    assert verify_receipt(tampered, jwk) is False


def test_canonical_json_sorts_keys():
    assert canonical_json({"b": 1, "a": 2}) == '{"a":2,"b":1}'
    assert json.loads(canonical_json({"z": [2, 1]})) == {"z": [2, 1]}


def test_score_from_verdict():
    assert score_from_verdict("allow", []) == 100
    assert score_from_verdict("warn", ["a"]) < 80
    assert score_from_verdict("block", ["a", "b"]) < 50
