#!/usr/bin/env python3
"""Build permits-data.json for the public Hartford Permit Pulse page from the verified CSV.
Usage: python3 build_data.py [path/to/sample-week-1.csv]"""
import csv, json, sys, os
from decimal import Decimal
from collections import Counter
HERE = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(os.path.dirname(HERE))  # .github/scripts -> repo root
DATA_DIR = os.environ.get("PERMIT_PULSE_DATA_DIR") or os.path.join(REPO_ROOT, "permit-pulse")
DEFAULT_SRC = os.environ.get("PERMIT_PULSE_SAMPLE_CSV") or os.path.join(os.path.dirname(REPO_ROOT), "ct-permit-pulse", "sample-week-1.csv")
src = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_SRC
status_path = os.path.join(os.path.dirname(os.path.abspath(src)), "source-status.json")
rows = [r for r in csv.DictReader(open(src, newline="", encoding="utf-8")) if r["town"] == "Hartford"]
permits = []
for r in rows:
    v = r["valuation_usd"].strip()
    permits.append({
        "id": r["permit_id"], "date": r["permit_date"], "address": r["address"],
        "type": r["permit_type"], "use": r["use_type"], "status": r["status"],
        "desc": r["description"].strip(), "value": float(Decimal(v)) if v else None,
        "trades": [t for t in r["trade_tags"].split(";") if t],
    })
permits.sort(key=lambda p: (p["date"], p["id"]), reverse=True)
total = sum(Decimal(r["valuation_usd"]) for r in rows if r["valuation_usd"].strip())
tc = Counter(t for p in permits for t in p["trades"])
gen = None
if os.path.exists(status_path):
    gen = json.load(open(status_path)).get("_run", {}).get("generated_at")
out = {
    "source": rows[0]["source_name"] if rows else "",
    "source_url": "https://data.hartford.gov/",
    "generated_at": gen,
    "stats": {
        "count": len(permits),
        "total_valuation": float(total),
        "date_min": min(p["date"] for p in permits),
        "date_max": max(p["date"] for p in permits),
        "trade_counts": dict(tc.most_common()),
        "untagged": sum(1 for p in permits if not p["trades"]),
    },
    "permits": permits,
}
json.dump(out, open(os.path.join(DATA_DIR, "permits-data.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print(json.dumps(out["stats"]), gen)
