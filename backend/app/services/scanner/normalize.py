import hashlib
import re
from typing import List

from .models import Finding

RANK = {"critical": 0, "high": 1, "medium": 2, "low": 3}


def _n(s: str) -> str:
    return re.sub(r"\s+", " ", s or "").strip()


def fingerprint(f: Finding) -> str:
    # Built from rule + file + the flagged code (not the line number) so it survives line shifts.
    key = "|".join([f.tool, f.rule_id, f.file_path, _n(f.anchor)])
    return hashlib.sha256(key.encode()).hexdigest()


def dedupe(findings: List[Finding]) -> List[Finding]:
    """1) drop exact repeats; 2) when two different tools flag the same file, line and CWE,
    keep the more severe report."""
    by_fp = {}
    for f in findings:
        f.fingerprint = fingerprint(f)
        by_fp.setdefault(f.fingerprint, f)

    by_loc = {}
    out = []
    for f in by_fp.values():
        if f.line and f.cwe:
            k = (f.file_path, f.line, f.cwe)
            prev = by_loc.get(k)
            if prev and prev.tool != f.tool:
                if RANK[f.severity] < RANK[prev.severity]:
                    out[out.index(prev)] = f
                    by_loc[k] = f
                continue
            by_loc[k] = f
        out.append(f)
    return sorted(out, key=lambda x: (RANK[x.severity], x.file_path, x.line or 0))
