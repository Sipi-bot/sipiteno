"""Derive addresses for candidate vault wallet keys. Prints ONLY derived addresses, never keys."""
import json, re, subprocess

VAULT_PATH = '/Users/sipi/portfolio/config/vault_local.json'

from cryptography.fernet import Fernet

def vault_key():
    r = subprocess.run(["/usr/bin/security", "find-generic-password", "-a", "sipi", "-s", "portfolio-vault-key", "-w"],
                       capture_output=True, text=True, timeout=10)
    if r.returncode == 0 and r.stdout.strip():
        return r.stdout.strip()
    return open('/Users/sipi/portfolio/config/.vault_key').read().strip()

cipher = Fernet(vault_key().encode())
vault = json.load(open(VAULT_PATH))

names = ['global:X402_TEST_PRIVATE_KEY', 'sanctionsai:X402_TEST_PAYER_KEY', 'global:SUI_SELLER_PRIVATE_KEY']

def find(d, name):
    if isinstance(d, dict):
        if name in d:
            return d[name]
        for vv in d.values():
            r = find(vv, name)
            if r:
                return r
    elif isinstance(d, list):
        for vv in d:
            r = find(vv, name)
            if r:
                return r
    return None

for name in names:
    entry = find(vault, name)
    if not entry:
        print('vault:%s -> NOT FOUND' % name)
        continue
    if isinstance(entry, dict) and 'value_encrypted' in entry:
        s = cipher.decrypt(entry['value_encrypted'].encode()).decode()
    else:
        s = str(entry)
    m = re.search(r'[0-9a-fA-F]{64}', s)
    if not m:
        print('vault:%s -> present, not EVM hex64 (len %d)' % (name, len(s)))
        continue
    pk = '0x' + m.group(0)
    out = subprocess.run(
        ['node', '-e',
         'const { privateKeyToAccount } = require("viem/accounts"); console.log(privateKeyToAccount(process.argv[1]).address);',
         pk],
        cwd='/Users/sipi/sipiteno', capture_output=True, text=True)
    print('vault:%s -> %s' % (name, out.stdout.strip() or 'DERIVE FAILED'))
