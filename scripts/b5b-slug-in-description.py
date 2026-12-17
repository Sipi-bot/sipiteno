#!/usr/bin/env python3
"""B5 follow-up: every description must contain its own slug (the test suite
and several audits assert `description.includes(slug)`), while the FIRST
sentence must still be "Use when ...". If the slug is missing, append
` Endpoint: <slug>.` and, if over 500 chars, drop middle sentences (never the
Use-when first sentence and never price/preview sentences)."""
import re, pathlib, json

ROOT = pathlib.Path("/Users/sipi/sipiteno/api/_lib/x402tools")
LIMIT = 450
D1 = re.compile(r'^(\s*description:\s*)"((?:[^"\\]|\\.)*)",?\s*$')
D2K = re.compile(r"^(\s*description:)\s*$")
QSTR = re.compile(r'^(\s*)"((?:[^"\\]|\\.)*)",?\s*$')
KEEP_RE = re.compile(r"(\$|on Base|Preview|USDC)")

def process(cur):
    m = re.match(r"^([a-z0-9][a-z0-9-]{2,60}):", cur)
    slug = m.group(1) if m else None
    return slug

fixed = 0
for f in sorted(ROOT.glob("*.mjs")):
    fname_slug = f.stem
    lines = f.read_text().split("\n")
    changed = False
    i = 0
    while i < len(lines):
        m1 = D1.match(lines[i])
        m2 = D2K.match(lines[i]) if not m1 and i + 1 < len(lines) else None
        m3 = QSTR.match(lines[i + 1]) if m2 else None
        if not m1 and not (m2 and m3):
            i += 1
            continue
        cur = m1.group(2) if m1 else m3.group(2)
        line_idx = i if m1 else i + 1
        indent = re.match(r"\s*", lines[line_idx]).group(0)
        new = None
        if fname_slug not in cur:
            # recover the route slug from the leading "slug:" if present, else filename
            lead = process(cur)
            slug = fname_slug
            if lead and lead.replace("-", "") in fname_slug.replace("-", ""):
                slug = fname_slug
            add = f" Endpoint: {slug}."
            sents = [s for s in cur.split(". ") if s]
            cand = ". ".join(sents)
            if not cand.endswith("."):
                cand += "."
            cand += add
            while len(cand) > LIMIT and len(sents) > 2:
                for j in range(1, len(sents) - 1):
                    if not KEEP_RE.search(sents[j]):
                        sents.pop(j)
                        break
                else:
                    break
                cand = ". ".join(sents)
                if not cand.endswith("."):
                    cand += "."
                cand += add
            if len(cand) <= LIMIT and cand != cur:
                new = cand
        if new is not None:
            if m1:
                lines[line_idx] = f'{indent}description: "{new}",'
            else:
                # two-line format: the replacement must be ONLY the quoted string
                lines[line_idx] = f'{indent}"{new}",'
            fixed += 1
            changed = True
        i = line_idx + 1
    if changed:
        f.write_text("\n".join(lines))

print(json.dumps({"slug_appended": fixed}))
