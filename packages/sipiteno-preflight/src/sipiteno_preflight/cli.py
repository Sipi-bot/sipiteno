from __future__ import annotations

import argparse
import json
import os
import sys

from .client import SipitenoError, env_api_key, preflight, summarize_preflight


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="sipiteno-preflight", description="Check an x402 URL with Sipiteno")
    parser.add_argument("url")
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--api-key", default=None)
    parser.add_argument("--referrer", default=os.environ.get("SIPITENO_REFERRER"))
    args = parser.parse_args(argv)
    api_key = args.api_key or env_api_key()
    preview = True if args.preview or not api_key else False
    try:
        body = preflight(args.url, api_key=api_key, referrer=args.referrer, preview=preview)
    except SipitenoError as err:
        print(f"FAIL  HTTP {err.status}", file=sys.stderr)
        print(json.dumps(err.body) if not isinstance(err.body, str) else err.body, file=sys.stderr)
        return 1
    summary = summarize_preflight(body)
    label = "PASS" if summary["pass"] else str(summary["verdict"]).upper()
    print(f"{label}  score {summary['score']}/100  verdict={summary['verdict']}")
    if summary["leaks"]:
        print("Top leaks:")
        for leak in summary["leaks"]:
            print(f"- {leak}")
    else:
        print("Top leaks: none")
    return 0 if summary["pass"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
