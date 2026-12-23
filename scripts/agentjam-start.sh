#!/bin/bash
# AgentJam executor launcher: pulls the API key from the Fernet vault at runtime,
# never writes it to disk, and runs the worker under python3.11-compatible env.
KEY=$(/Users/sipi/.local/bin/python3.11 - <<'PY'
import json, os, sys
from cryptography.fernet import Fernet
k = os.popen('/usr/bin/security find-generic-password -a sipi -s portfolio-vault-key -w').read().strip()
if not k:
    k = open(os.path.expanduser('~/portfolio/config/.vault_key')).read().strip()
v = json.load(open(os.path.expanduser('~/portfolio/config/vault_local.json')))
print(Fernet(k.encode()).decrypt(v['global:AGENTJAM_API_KEY']['value_encrypted'].encode()).decode())
PY
)
if [ -z "$KEY" ]; then echo "$(date -u +%FT%TZ) no vault key, abort" >> ~/sipiteno/logs/agentjam-worker.log; exit 1; fi
cd ~/sipiteno
export AGENTJAM_API_KEY="$KEY"
echo "$(date -u +%FT%TZ) starting agentjam-worker" >> ~/sipiteno/logs/agentjam-worker.log
exec node scripts/agentjam-worker.mjs >> ~/sipiteno/logs/agentjam-worker.log 2>&1
