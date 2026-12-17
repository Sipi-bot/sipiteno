#!/usr/bin/env python3
"""Settle the sweep-e routes: reads route paths from /tmp/sweepe-routes.txt."""
import pathlib, subprocess, sys

routes = [l.strip() for l in open("/tmp/sweepe-routes.txt") if l.strip() and not l.startswith("#")]
script = pathlib.Path.home() / "sipiteno/scripts/bazaar-settle.py"
proc = subprocess.run([sys.executable, str(script)] + routes, capture_output=True, text=True, timeout=300)
print(proc.stdout)
print(proc.stderr[-400:] if proc.returncode else "")
