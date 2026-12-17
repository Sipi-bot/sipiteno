#!/usr/bin/env python3
"""Settle the sweep-f routes: reads route paths from /tmp/sweepf-routes.txt."""
import pathlib, subprocess, sys

routes = [l.strip() for l in open("/tmp/sweepf-routes.txt") if l.strip() and not l.startswith("#")]
script = pathlib.Path.home() / "sipiteno/scripts/bazaar-settle.py"
proc = subprocess.run([sys.executable, str(script)] + routes, capture_output=True, text=True, timeout=220)
print(proc.stdout)
print(proc.stderr[-300:] if proc.returncode else "")
