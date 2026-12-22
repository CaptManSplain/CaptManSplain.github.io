#!/usr/bin/env python3
"""Refresh permit-pulse/permits-data.json from Hartford's live public ArcGIS open data.

Self-contained, Python standard library only (no poppler, no API keys).
Hartford query, cleaning, trade-tagging and dedupe logic copied from
ct-permit-pulse/fetch_permits.py; JSON shape matches permit-pulse/build_data.py.

Usage:
  python3 permit-pulse/refresh_hartford.py            # fetch last 30 days and update permits-data.json
  python3 permit-pulse/refresh_hartford.py --dry-run  # fetch and report, write nothing
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from collections import Counter, OrderedDict
from decimal import Decimal
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "permits-data.json")
UA = "Mozilla/5.0 (compatible; CTPermitPulse/0.1; public-records research)"
HARTFORD_LAYER = (
    "https://utility.arcgis.com/usrsvcs/servers/d595ae995fb049d3ac54919ebf24b1ac/"
    "rest/services/HartfordOpenDataTables/FeatureServer/0"
)
TRADES = [
    "roofing",
    "decks_carpentry",
    "electrical",
    "plumbing_hvac",
    "excavation_concrete",
    "dumpster_demo",
    "remodel_addition",
    "solar_energy",
    "new_build",
]

TRADE_PATTERNS = OrderedDict([
    ("roofing", [r"roofing", r"shingle", r"re-?\s?roof", r"\broofs?\s+(replace|repair)",
                 r"(replace|repair|new|strip|tear[- ]?off)\w*\s+(the\s+|existing\s+|old\s+|entire\s+)*roof\b",
                 r"\broof\s+(replacement|repair|s\b)", r"strip\s+(and\s+replace\s+)?roof\b"]),
    ("decks_carpentry", [r"(?<!roof )(?<!wood )(?<!remaining )\bdecks?\b(?!\s*(seam|ing))", r"\bporch", r"\bfenc(e|ing)\b",
                         r"\brailings?\b", r"\bstairs?\b(?!\s*door)", r"gazebo", r"pergola", r"pavill?ion"]),
    ("electrical", [r"electric", r"\bwiring\b", r"\bwire\b", r"\brewire", r"\bamps?\b", r"service upgrade",
                    r"\bcircuits?\b", r"\boutlets?\b", r"\bev charger", r"panel upgrade", r"generator"]),
    ("plumbing_hvac", [r"plumb", r"mechanical", r"boiler", r"furnace", r"water heater", r"\bhvac\b",
                       r"heat pump", r"mini[- ]?split", r"\bgas\b", r"propane", r"oil tank",
                       r"sprinkler", r"air handler", r"condenser", r"\bduct"]),
    ("excavation_concrete", [r"excavat", r"foundation", r"footing", r"concrete", r"grading", r"retaining wall",
                             r"septic", r"drainage", r"site work"]),
    ("dumpster_demo", [r"demoli", r"\bdemo\b", r"dumpster", r"tear[- ]?down", r"\bgutted\b"]),
    ("remodel_addition", [r"alteration", r"remodel", r"renovat", r"\baddition\b", r"fit[- ]?out", r"tenant",
                          r"kitchen", r"bath", r"interior", r"basement finish", r"convert", r"\bsiding\b",
                          r"\bwindows?\b", r"\bdoors?\b"]),
    ("solar_energy", [r"\bsolar", r"\bpv\b", r"photovolt", r"powerwall", r"energy storage", r"batter"]),
    ("new_build", [r"new construction", r"new (single|two|1|2)[- ]family", r"new dwelling", r"new home",
                   r"new building", r"new house"]),
])

TYPE_TRADE_HINTS = [
    (r"electrical", "electrical"),
    (r"plumbing|mechanical", "plumbing_hvac"),
    (r"solar", "solar_energy"),
    (r"demolition", "dumpster_demo"),
    (r"alteration|addition", "remodel_addition"),
    (r"new construction", "new_build"),
    (r"foundation", "excavation_concrete"),
]


def http_get(url: str, timeout: int = 60, retries: int = 3) -> bytes:
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                if resp.status != 200:
                    raise RuntimeError(f"HTTP {resp.status} for {url}")
                return resp.read()
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"GET failed for {url}: {last}")


def clean_text(value) -> str:
    if value is None:
        return ""
    s = str(value).replace("\xa0", " ")
    if "\u00e2\u20ac" in s:
        try:
            s = s.encode("cp1252", errors="strict").decode("utf-8")
        except (UnicodeEncodeError, UnicodeDecodeError):
            pass
    s = s.replace("\u00c2", "")
    s = s.replace("**", "")
    s = re.sub(r"\s+", " ", s).strip()
    return s


def tag_trades(permit_type: str, description: str) -> list[str]:
    text = f"{permit_type} {description}".lower()
    tags = []
    for trade, pats in TRADE_PATTERNS.items():
        if any(re.search(p, text) for p in pats):
            tags.append(trade)
    ptype = permit_type.lower()
    for pat, trade in TYPE_TRADE_HINTS:
        if re.search(pat, ptype) and trade not in tags:
            tags.append(trade)
    return [t for t in TRADES if t in tags]


def fmt_cost(cost) -> str:
    if cost in (None, ""):
        return ""
    try:
        return f"{float(str(cost).replace(',', '').replace('$', '')):.2f}".rstrip("0").rstrip(".")
    except ValueError:
        return ""


# ---------------------------------------------------------------- Hartford
def fetch_hartford(start: dt.date, end: dt.date) -> tuple[list[dict], dict]:
    where = (
        f"DateIssued >= timestamp '{start.isoformat()} 00:00:00' AND "
        f"DateIssued < timestamp '{(end + dt.timedelta(days=1)).isoformat()} 00:00:00'"
    )
    rows: list[dict] = []
    offset = 0
    page = 1000
    while True:
        params = {
            "where": where,
            "outFields": "*",
            "orderByFields": "DateIssued DESC, RECORD_ID ASC",
            "resultOffset": str(offset),
            "resultRecordCount": str(page),
            "returnGeometry": "false",
            "f": "json",
        }
        url = HARTFORD_LAYER + "/query?" + urllib.parse.urlencode(params)
        data = json.loads(http_get(url).decode("utf-8"))
        if "error" in data:
            raise RuntimeError(f"Hartford ArcGIS error: {data['error']}")
        feats = data.get("features", [])
        rows.extend(f["attributes"] for f in feats)
        if not feats or (len(feats) < page and not data.get("exceededTransferLimit")):
            break
        offset += len(feats)

    out = []
    for a in rows:
        issued_ms = a.get("DateIssued")
        if issued_ms is None:
            continue
        issued = dt.datetime.fromtimestamp(issued_ms / 1000, dt.timezone.utc).date()
        if not (start <= issued <= end):
            continue
        status = clean_text(a.get("RECORD_STATUS"))
        if status.lower() in {"denied", "closed - denied", "void", "voided", "withdrawn", "cancelled", "canceled"}:
            continue
        ptype = clean_text(a.get("B1_APP_TYPE_ALIAS"))
        desc = clean_text(a.get("DESCRIPTION"))
        out.append({
            "town": "Hartford",
            "permit_id": clean_text(a.get("RECORD_ID")),
            "permit_date": issued.isoformat(),
            "date_basis": "issued",
            "application_date": clean_text(a.get("DATE_OPENED")),
            "address": clean_text(a.get("PROPERTY_ADDRESS")),
            "permit_type": ptype,
            "use_type": clean_text(a.get("RECORD_TYPE_TYPE")),
            "status": status,
            "description": desc,
            "valuation_usd": fmt_cost(a.get("Total_Construction_Cost")),
            "trade_tags": tag_trades(ptype, desc),
            "source_name": "City of Hartford Open Data - Building Permits 20200101 to Current",
            "source_url": HARTFORD_LAYER,
        })
    meta = {"endpoint": HARTFORD_LAYER, "raw_rows": len(rows), "kept_rows": len(out)}
    return out, meta


def dedupe(rows: list[dict]) -> tuple[list[dict], int]:
    seen_ids = set()
    seen_keys = set()
    out = []
    removed = 0
    for r in rows:
        id_key = (r["town"].lower(), r["permit_id"].lower()) if r["permit_id"] else None
        addr_key = (r["town"].lower(), re.sub(r"[^a-z0-9]", "", r["address"].lower()), r["permit_date"],
                    r["permit_type"].lower(), r["description"].lower()[:60])
        if (id_key and id_key in seen_ids) or addr_key in seen_keys:
            removed += 1
            continue
        if id_key:
            seen_ids.add(id_key)
        seen_keys.add(addr_key)
        out.append(r)
    return out, removed


def build(rows: list[dict], generated_at: str) -> dict:
    permits = []
    for r in rows:
        v = str(r["valuation_usd"]).strip()
        tags = r["trade_tags"]
        permits.append({
            "id": r["permit_id"], "date": r["permit_date"], "address": r["address"],
            "type": r["permit_type"], "use": r["use_type"], "status": r["status"],
            "desc": r["description"].strip(), "value": float(Decimal(v)) if v else None,
            "trades": [t for t in tags.split(";") if t] if isinstance(tags, str) else list(tags),
        })
    permits.sort(key=lambda p: (p["date"], p["id"]), reverse=True)
    total = sum((Decimal(str(r["valuation_usd"])) for r in rows if str(r["valuation_usd"]).strip()), Decimal("0"))
    tc = Counter(t for p in permits for t in p["trades"])
    return {
        "source": rows[0]["source_name"] if rows else "City of Hartford Open Data - Building Permits 20200101 to Current",
        "source_url": "https://data.hartford.gov/",
        "generated_at": generated_at,
        "stats": {
            "count": len(permits),
            "total_valuation": float(total),
            "date_min": min(p["date"] for p in permits) if permits else None,
            "date_max": max(p["date"] for p in permits) if permits else None,
            "trade_counts": dict(tc.most_common()),
            "untagged": sum(1 for p in permits if not p["trades"]),
        },
        "permits": permits,
    }


def content(d: dict) -> str:
    """Comparable content, ignoring the generated_at timestamp."""
    return json.dumps({k: v for k, v in d.items() if k != "generated_at"}, sort_keys=True, ensure_ascii=False)


def main() -> int:
    ap = argparse.ArgumentParser(description="Refresh Hartford Permit Pulse data")
    ap.add_argument("--days", type=int, default=30)
    ap.add_argument("--end", help="window end date YYYY-MM-DD (default: today, New York time)")
    ap.add_argument("--dry-run", action="store_true", help="fetch and report only; do not write")
    args = ap.parse_args()

    end = dt.date.fromisoformat(args.end) if args.end else dt.datetime.now(ZoneInfo("America/New_York")).date()
    start = end - dt.timedelta(days=args.days - 1)
    rows, meta = fetch_hartford(start, end)
    rows, removed = dedupe(rows)
    print(f"[refresh] window {start}..{end}: raw {meta['raw_rows']}, kept {len(rows)}, duplicates removed {removed}")
    if not rows:
        print("[refresh] no rows returned; leaving permits-data.json unchanged", file=sys.stderr)
        return 1

    now_et = dt.datetime.now(ZoneInfo("America/New_York")).replace(tzinfo=None, microsecond=0).isoformat()
    new = build(rows, now_et)
    old = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else None
    changed = old is None or content(old) != content(new)
    s = new["stats"]
    print(f"[refresh] {s['count']} permits, total valuation {s['total_valuation']:.2f}, issued {s['date_min']}..{s['date_max']}")
    print(f"[refresh] trades {s['trade_counts']}")
    if old is not None:
        old_ids = {p["id"] for p in old["permits"]}
        new_ids = {p["id"] for p in new["permits"]}
        print(f"[refresh] current file: {old['stats']['count']} permits; added {len(new_ids - old_ids)}, dropped {len(old_ids - new_ids)}")
    print(f"[refresh] changed vs current file: {changed}")
    if args.dry_run:
        print("[refresh] dry run: nothing written")
    elif changed:
        with open(OUT, "w", encoding="utf-8") as fh:
            json.dump(new, fh, ensure_ascii=False, separators=(",", ":"))
        print(f"[refresh] wrote {OUT}")
    else:
        print("[refresh] unchanged: nothing written")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as fh:
            fh.write(f"### Hartford Permit Pulse refresh\n\n- Window: {start} to {end}\n- Permits: {s['count']}\n"
                     f"- Total valuation: ${s['total_valuation']:,.2f}\n- Issued: {s['date_min']} to {s['date_max']}\n"
                     f"- Data changed: {'yes' if changed else 'no'}{' (dry run)' if args.dry_run else ''}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
