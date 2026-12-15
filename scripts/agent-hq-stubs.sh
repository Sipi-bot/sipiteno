#!/bin/bash
# Generate SPA stub HTML files AND patch Vercel output config for client-side routes.
# Vercel's auto-generated catch-all uses `check: true`, which only serves
# `/index.html` if a file exists at the matched source path. For SPA routes
# with dynamic segments (e.g. /agent-hq/:id), we patch the output config to
# add explicit unchecked rewrites.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -d "dist" ]; then
  echo "agent-hq-stubs: dist/ missing, skipping"
  exit 0
fi

INDEX="dist/index.html"
if [ ! -f "$INDEX" ]; then
  echo "agent-hq-stubs: dist/index.html missing, skipping"
  exit 0
fi

# ---- Phase 1: Create stub .html files for statically-routable SPA paths ----
# These satisfy Vercel's check:true on the catch-all rewrite.
# Dynamic routes use a literal bracket file ([startupId].html) — the Vercel
# rewrite maps /agent-hq/:startupId to this file, check:true verifies it exists,
# and react-router-dom parses the :startupId param client-side.
cp "$INDEX" dist/agent-hq.html
mkdir -p dist/agent-hq
cp "$INDEX" dist/agent-hq/approvals.html
cp "$INDEX" dist/agent-hq/audit.html
cp "$INDEX" dist/agent-hq/detail.html
cp "$INDEX" dist/auth.html
mkdir -p dist/admin
cp "$INDEX" dist/admin/blog-generator.html
cp "$INDEX" dist/admin/contact-submissions.html

echo "agent-hq-stubs: created SPA stub files"

# ---- Phase 2: Sync stubs to Vercel output ----
if [ -d ".vercel/output/static" ]; then
  cp "$INDEX" .vercel/output/static/agent-hq.html 2>/dev/null || true
  mkdir -p .vercel/output/static/agent-hq
  cp "$INDEX" .vercel/output/static/agent-hq/approvals.html 2>/dev/null || true
  cp "$INDEX" .vercel/output/static/agent-hq/audit.html 2>/dev/null || true
  cp "$INDEX" .vercel/output/static/agent-hq/detail.html 2>/dev/null || true
  cp "$INDEX" .vercel/output/static/auth.html 2>/dev/null || true
  mkdir -p .vercel/output/static/admin
  cp "$INDEX" .vercel/output/static/admin/blog-generator.html 2>/dev/null || true
  cp "$INDEX" .vercel/output/static/admin/contact-submissions.html 2>/dev/null || true
  echo "agent-hq-stubs: synced to .vercel/output/static/"
fi

# ---- Phase 3: Patch output config for dynamic SPA routes ----
# The Vercel build auto-adds `check: true` to all file rewrites. For dynamic
# routes like /agent-hq/:startupId, we need an unchecked rewrite so the SPA
# handles any UUID. We insert it BEFORE the existing catch-all.
CONFIG=".vercel/output/config.json"
if [ -f "$CONFIG" ] && command -v python3 &>/dev/null; then
  python3 -c "
import json, sys

with open('$CONFIG') as f:
    config = json.load(f)

routes = config.get('routes', [])

# Find the catch-all rewrite that sends (.*) -> /index.html
# and insert our dynamic SPA routes right before it.
new_routes = []
for route in routes:
    src = route.get('src', '')
    dest = route.get('dest', '')
    # This is the catch-all: ^(?:/(.*))$ -> /index.html
    if src == '^(?:/(.*))$' and dest == '/index.html' and route.get('check'):
        # Insert our unchecked SPA routes before the catch-all
        new_routes.append({
            'src': '^/agent-hq/([^/]+)$',
            'dest': '/index.html'
        })
        new_routes.append({
            'src': '^/auth$',
            'dest': '/index.html'
        })
        new_routes.append({
            'src': '^/admin/(.*)$',
            'dest': '/index.html'
        })
    new_routes.append(route)

config['routes'] = new_routes

with open('$CONFIG', 'w') as f:
    json.dump(config, f, indent=2)

print(f'agent-hq-stubs: patched output config ({len(new_routes)} routes total)')
" 2>&1
else
  echo "agent-hq-stubs: skipping config patch (no config or no python3)"
fi
