#!/usr/bin/env python3
"""B5 (greenlight 17 Dec): first sentence of every paid-route description
becomes a plain "Use when <agent situation>." built from the route's own job.
No new factual claims: the situation clause reuses the description's own first
sentence (slug prefix stripped), with only connective boilerplate ("you need",
"your agent"). Tail trimmed to the CDP 500-char limit by dropping trailing
sentences (never the price/preview sentence). Idempotent; prints a summary."""
import json, re, sys, pathlib

ROOT = pathlib.Path("/Users/sipi/sipiteno/api/_lib/x402tools")
LIMIT = 450
VERBS = ("composes|builds|shows|returns|checks|parses|scores|flags|decodes|gives|tells|fits|sizes|prices|values|ranks|screens|verifies|decides|estimates|simulates|computes|compares|calculates|projects|reads|extracts|finds|lists|tracks|watches|probes|tests|audits|summarizes|explains|maps|detects|measures|benchmarks|answers|turns|cuts|settles|pays|keeps|stops|blocks|grades|rates|names|joins|spots|catches|warns|picks|plans|splits|routes|runs|encodes|signs|gates|solves|breaks|compares|prevents|replaces|adds|removes|captures|classifies|monitors|predicts|recommends|reports|resolves|simulates|stresses|surfaces|unpacks|validates|weighs")
VERB_RE = re.compile(rf"^({VERBS})\b", re.I)
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{2,60}:\s*")
SENT_SPLIT = re.compile(r"(?<=\.)\s+")
# sentence boundary: period followed by space + capital/quote, NOT decimals/abbrevs
BOUND = re.compile(r"\.(?=\s+[A-Z(\u201c\"])")
KEEP_RE = re.compile(r"(\$|on Base|Preview|preview|USDC)")

def lower_first(s):
    w = s.split(" ", 1)[0]
    if w.isupper() and len(w) > 1:  # acronyms (MCP, USDC, API) stay
        return s
    return s[:1].lower() + s[1:]

def first_split(d):
    m = BOUND.search(d)
    if not m:
        return d, ""
    return d[: m.start() + 1], d[m.end() + 1 :]

def make_use_when(desc):
    if desc.lstrip().lower().startswith("use when"):
        return None  # already compliant, never stack
    first, rest = first_split(desc)
    core = first.strip().rstrip(".")
    core = SLUG_RE.sub("", core, count=1)
    if not core:
        return None
    if re.match(r"^(You|Your|An? agent|Agents)\b", core, re.I):
        sit = core
    elif VERB_RE.match(core):
        sit = "your agent " + lower_first(core)
    else:
        sit = "you need " + lower_first(core)
    new = "Use when " + sit.strip() + "."
    tail = rest.strip()
    if tail:
        out = new + " " + tail
    else:
        out = new
    if len(out) > LIMIT:
        sents = SENT_SPLIT.split(tail)
        keep, drop_pool = [], []
        for s in sents:
            (keep if KEEP_RE.search(s) else drop_pool).append(s)
        while drop_pool and len(new + " " + " ".join(keep)) > LIMIT:
            keep.insert(0, drop_pool.pop())
        while len(new + " " + " ".join(keep)) > LIMIT and keep:
            keep.pop()
        out = new + (" " + ". ".join(keep) if keep else "")
        if keep:
            out = new + " " + ". ".join(keep)
            if not out.endswith("."):
                out += "."
    return out if len(out) <= LIMIT else None

# description is either:  description: "...",   or   description:\n    "...",
D1 = re.compile(r'^(\s*description:\s*)"((?:[^"\\]|\\.)*)",?\s*$')
D2K = re.compile(r'^(\s*description:)\s*$')
QSTR = re.compile(r'^(\s*)"((?:[^"\\]|\\.)*)",?\s*$')

changed, already, skipped = [], 0, []
for f in sorted(ROOT.glob("*.mjs")):
    lines = f.read_text().split("\n")
    i = 0
    hit = False
    while i < len(lines):
        m1 = D1.match(lines[i])
        if m1:
            cur = m1.group(2)
            new = make_use_when(cur)
            if new is None:
                skipped.append(f.name)
            elif new != cur:
                indent = re.match(r"\s*", lines[i]).group(0)
                lines[i] = f'{indent}description: "{new}",'
                changed.append(f.name)
                hit = True
            else:
                already += 1
            i += 1
            continue
        m2 = D2K.match(lines[i])
        if m2 and i + 1 < len(lines):
            m3 = QSTR.match(lines[i + 1])
            if m3:
                cur = m3.group(2)
                new = make_use_when(cur)
                if new is None:
                    skipped.append(f.name)
                elif new != cur:
                    indent = re.match(r"\s*", lines[i + 1]).group(0)
                    lines[i + 1] = f'{indent}"{new}",'
                    changed.append(f.name)
                    hit = True
                else:
                    already += 1
                i += 2
                continue
        i += 1
    if hit:
        f.write_text("\n".join(lines))

print(json.dumps({"changed": len(changed), "already_ok": already, "could_not": skipped[:20]}))
