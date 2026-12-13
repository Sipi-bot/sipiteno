# -*- coding: utf-8 -*-
"""Route-map wiring for Pass 212 batch (5 tools). Adds import + map entry per tool."""
import re, io

p = "/Users/sipi/sipiteno/api/x402/[tool].mjs"
src = open(p, encoding="utf-8").read()

tools = [
    ("keylessRoiTool", "x402-keyless-roi"),
    ("earnReadinessTool", "x402-earn-readiness"),
    ("toolReputationTool", "x402-tool-reputation"),
    ("marginalValueTool", "x402-marginal-value"),
    ("vendorCompareTool", "x402-vendor-compare"),
]

anchor_import = 'import {sellerStandingTool} from "../_lib/x402tools/x402-seller-standing.mjs";'
assert anchor_import in src
adds = "".join(f'\nimport {{{stem}}} from "../_lib/x402tools/{slug}.mjs";' for stem, slug in tools)
src = src.replace(anchor_import, anchor_import + adds, 1)

anchor_map = '"x402-seller-standing": sellerStandingTool,'
assert anchor_map in src
adds_map = "".join(f'\n  "{slug}": {stem},' for stem, slug in tools)
src = src.replace(anchor_map, anchor_map + adds_map, 1)

open(p, "w", encoding="utf-8").write(src)
for stem, slug in tools:
    assert f'"{slug}": {stem},' in src
    assert f'import {{{stem}}}' in src
print("wired 5 tools into route map")
