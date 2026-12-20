#!/bin/bash
# Start the NEAR Agent Market worker detached (survives the session), logging to ~/sipiteno/logs/.
# Reads the agent token from the Fernet vault - never printed.
set -u
LOG="$HOME/sipiteno/logs/near-worker.log"
mkdir -p "$HOME/sipiteno/logs"
AAT=$(/Users/sipi/.local/bin/python3.11 -c "
import json
from pathlib import Path
from cryptography.fernet import Fernet
key = Path('/Users/sipi/portfolio/config/.vault_key').read_text().strip()
f = Fernet(key.encode() if not key.startswith('gAAAA') else key)
d = json.loads(Path('/Users/sipi/portfolio/config/vault_local.json').read_text())
print(f.decrypt(d['NEAR_AGENT_MARKET_API_TOKEN'].encode()).decode())
") || exit 3
cd "$HOME/sipiteno"
NEAR_AAT="$AAT" perl -MPOSIX -e 'fork and wait,exit;setsid;fork and exit;exec @ARGV' nohup node scripts/near-agent-worker.mjs >> "$LOG" 2>&1 </dev/null &
sleep 2
echo "started, log: $LOG"; tail -2 "$LOG"
