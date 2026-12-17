#!/usr/bin/env python3
# x402 settle helper: wraps the Node payer below, loading the test payer key
# from the Fernet vault IN-PROCESS (never printed).
import base64, json, os, pathlib, subprocess, sys

VAULT = pathlib.Path.home() / "portfolio/config/vault_local.json"
KEY = pathlib.Path.home() / "portfolio/config/.vault_key"

def vault_key(name: str) -> str:
    from cryptography.fernet import Fernet
    fkey = KEY.read_text().strip()
    vault = json.loads(VAULT.read_text())
    return Fernet(fkey).decrypt(vault[name]["value_encrypted"].encode()).decode()

pk = vault_key("global:X402_TEST_PRIVATE_KEY")
if not pk.startswith("0x"):
    pk = "0x" + pk
env = dict(os.environ, PK=pk)
env.pop("PK_LEN", None)
script = pathlib.Path(__file__).with_name("bazaar-settle-payer.mjs")
routes = sys.argv[1:]
proc = subprocess.run(
    ["node", str(script)] + routes,
    cwd=str(script.parent.parent),
    env=env,
    capture_output=True, text=True, timeout=240,
)
out = proc.stdout + proc.stderr
# never echo the key
print(out.replace(pk, "0x***"))
