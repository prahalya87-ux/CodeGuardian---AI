"""Security debt scoring. Pure functions with no database access so the maths is easy to inspect and test.

debt(finding) = base(severity) x age x exposure x recurrence

  base        critical 40 | high 20 | medium 8 | low 2
  age         1 + min(age_days, 90) / 90            (1.0x new  ->  2.0x at 90+ days)
  exposure    secrets 1.5 | request-handling code paths 1.25 | test/example code 0.5 | otherwise 1.0   (heuristic)
  recurrence  1 + 0.5 x min(times it came back, 3)  (1.0x -> 2.5x)

Project debt = sum over the findings observed in a scan. Verified-fixed findings contribute nothing.
Exploitability is reflected only through the scanner's severity (e.g. Semgrep impact x likelihood);
no external exploit feeds are used in this build.
"""
import math
import re

BASE = {"critical": 40, "high": 20, "medium": 8, "low": 2}
SLA_DAYS = {"critical": 7, "high": 30, "medium": 90, "low": 180}
AGE_CAP_DAYS = 90
EXPOSED = {"api", "apis", "route", "routes", "controller", "controllers", "view", "views", "handler", "handlers",
           "server", "auth", "login", "web", "endpoint", "endpoints"}
TESTISH = {"test", "tests", "__tests__", "spec", "specs", "mock", "mocks", "fixture", "fixtures", "example", "examples", "docs"}

FORMULA = {
    "base": BASE,
    "age": "1 + min(age_days, 90) / 90",
    "exposure": "secrets 1.5, request-handling paths 1.25, test/example code 0.5, otherwise 1.0 (path heuristic)",
    "recurrence": "1 + 0.5 x min(recurrences, 3)",
    "sla_days": SLA_DAYS,
}


def exposure_factor(tool: str, path: str) -> float:
    if tool == "gitleaks":
        return 1.5
    if tool == "osv":
        return 1.0
    segs = [s for s in re.split(r"[\\/]", (path or "").lower()) if s]
    name = segs[-1].rsplit(".", 1)[0] if segs else ""
    if (set(segs[:-1]) & TESTISH) or name.startswith("test_") or name.endswith(("_test", ".test", ".spec")):
        return 0.5
    if set(segs[:-1]) & EXPOSED:
        return 1.25
    return 1.0


def finding_debt(severity: str, tool: str, path: str, age_days: float, recurrence: int) -> float:
    age = 1 + min(max(age_days, 0), AGE_CAP_DAYS) / AGE_CAP_DAYS
    rec = 1 + 0.5 * min(max(recurrence, 0), 3)
    return round(BASE[severity] * age * exposure_factor(tool, path) * rec, 1)


def predict(debts: list, horizon: int = 3, min_points: int = 4) -> dict:
    """Linear-trend estimate over the last <=8 scans, projected `horizon` scans ahead.
    Only produced with enough history; always an estimate, never a guarantee."""
    note = "Estimate from a straight-line trend of past scans. It assumes recent behaviour continues and is not a guarantee."
    if len(debts) < min_points:
        return {"available": False, "reason": f"Predictions need at least {min_points} scans of history; this project has {len(debts)}.", "note": note}

    ys = debts[-8:]
    n = len(ys)
    mx, my = (n - 1) / 2, sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in range(n))
    slope = sum((x - mx) * (y - my) for x, y in zip(range(n), ys)) / sxx
    icpt = my - slope * mx
    resid = [y - (icpt + slope * x) for x, y in enumerate(ys)]
    sd = math.sqrt(sum(r * r for r in resid) / (n - 2)) if n > 2 else 0.0
    ss_tot = sum((y - my) ** 2 for y in ys)
    r2 = 1 - sum(r * r for r in resid) / ss_tot if ss_tot > 0 else 0.0

    points = []
    for i in range(1, horizon + 1):
        mid = max(0.0, icpt + slope * (n - 1 + i))
        band = sd * (1 + 0.25 * i)
        points.append({"step": i, "projected": round(mid, 1), "low": round(max(0.0, mid - band), 1), "high": round(mid + band, 1)})

    rel = slope / max(my, 1.0)
    direction = "deteriorating" if rel > 0.05 else "improving" if rel < -0.05 else "stable"
    return {"available": True, "basis_scans": n, "slope_per_scan": round(slope, 1), "direction": direction,
            "confidence": "moderate" if r2 >= 0.7 else "low", "points": points, "note": note}
