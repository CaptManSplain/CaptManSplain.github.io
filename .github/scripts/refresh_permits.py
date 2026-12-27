#!/usr/bin/env python3
"""Refresh permit-pulse/permits-data.json from live public Connecticut municipal portals.

Self-contained, Python standard library only (no API keys, no third-party deps).
Covers 6 Connecticut cities:
  - Hartford: LIVE (City of Hartford ArcGIS Open Data FeatureServer/0)
  - Groton (Town of Groton): LIVE (Tyler EnerGov Self-Service public search API)
  - New Haven, New London, Waterbury, Bridgeport: tracked transparently with official
    portal links & exact technical status until public non-gated feeds are available.

Graceful per-city fallback: if one live city's API is temporarily unreachable,
its prior verified records from permits-data.json are preserved so other cities
still refresh cleanly.

Usage:
  python3 .github/scripts/refresh_permits.py            # fetch last 30 days and update permit-pulse/permits-data.json
  python3 .github/scripts/refresh_permits.py --dry-run  # fetch and report, write nothing

Output location: <repo>/permit-pulse/permits-data.json (override with PERMIT_PULSE_DATA_DIR).
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, OrderedDict
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from zoneinfo import ZoneInfo

HERE = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(os.path.dirname(HERE))  # .github/scripts -> repo root
DATA_DIR = os.environ.get("PERMIT_PULSE_DATA_DIR") or os.path.join(REPO_ROOT, "permit-pulse")
OUT = os.path.join(DATA_DIR, "permits-data.json")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"

HARTFORD_LAYER = (
    "https://utility.arcgis.com/usrsvcs/servers/d595ae995fb049d3ac54919ebf24b1ac/"
    "rest/services/HartfordOpenDataTables/FeatureServer/0"
)
HARTFORD_PORTAL = "https://data.hartford.gov/"

GROTON_BASE = "https://townofgrotonct-energovweb.tylerhost.net/apps/selfservice"
GROTON_TENANT_ID = "1"
GROTON_TENANT_NAME = "EnerGov_Prod"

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
                    r"\bcircuits?\b", r"\boutlets?\b", r"\bev charger", r"panel upgrade", r"panel swap", r"generator"]),
    ("plumbing_hvac", [r"plumb", r"mechanical", r"boiler", r"furnace", r"water heater", r"\bhvac\b",
                       r"heat pump", r"mini[- ]?split", r"\bgas\b", r"propane", r"oil tank",
                       r"sprinkler", r"air handler", r"condenser", r"\bduct", r"a/c\b", r"air condition"]),
    ("excavation_concrete", [r"excavat", r"foundation", r"footing", r"concrete", r"grading", r"retaining wall",
                             r"septic", r"drainage", r"site work", r"driveway"]),
    ("dumpster_demo", [r"demoli", r"\bdemo\b", r"dumpster", r"tear[- ]?down", r"\bgutted\b"]),
    ("remodel_addition", [r"alteration", r"remodel", r"renovat", r"\baddition\b", r"fit[- ]?out", r"tenant",
                          r"kitchen", r"bath", r"interior", r"basement finish", r"convert", r"\bsiding\b",
                          r"\bwindows?\b", r"\bdoors?\b", r"sheetrock", r"framing"]),
    ("solar_energy", [r"\bsolar", r"\bpv\b", r"photovolt", r"powerwall", r"energy storage", r"batter"]),
    ("new_build", [r"new construction", r"new (single|two|1|2)[- ]family", r"new dwelling", r"new home",
                   r"new building", r"new house"]),
])

TYPE_TRADE_HINTS = [
    (r"electrical", "electrical"),
    (r"plumbing|mechanical|hvac|gas", "plumbing_hvac"),
    (r"solar", "solar_energy"),
    (r"demolition", "dumpster_demo"),
    (r"alteration|addition|remodel", "remodel_addition"),
    (r"new construction", "new_build"),
    (r"foundation|excavat", "excavation_concrete"),
    (r"roof", "roofing"),
    (r"deck|porch|fence", "decks_carpentry"),
]

COMING_SOON_CITIES = [
    {
        "city": "New Haven",
        "slug": "new-haven",
        "status": "coming_soon",
        "count": 0,
        "total_valuation": 0.0,
        "valued_count": 0,
        "date_min": None,
        "date_max": None,
        "source_name": "City of New Haven — CitySquared (Municity 5)",
        "source_url": "https://www.newhavenct.gov/?navid=525",
        "portal_url": "https://www.citysquared.com",
        "last_updated": None,
        "note": "Municipal portal requires account login (HTTP 401 on unauthenticated API); no public ArcGIS permit feed.",
    },
    {
        "city": "New London",
        "slug": "new-london",
        "status": "coming_soon",
        "count": 0,
        "total_valuation": 0.0,
        "valued_count": 0,
        "date_min": None,
        "date_max": None,
        "source_name": "City of New London — OpenGov Permitting",
        "source_url": "https://newlondonct.portal.opengov.com/",
        "portal_url": "https://newlondonct.portal.opengov.com/",
        "last_updated": None,
        "note": "Public search is protected by Cloudflare Turnstile CAPTCHA (HTTP 403 on automated queries); no public ArcGIS permit feed.",
    },
    {
        "city": "Waterbury",
        "slug": "waterbury",
        "status": "coming_soon",
        "count": 0,
        "total_valuation": 0.0,
        "valued_count": 0,
        "date_min": None,
        "date_max": None,
        "source_name": "City of Waterbury — OpenGov Permitting",
        "source_url": "https://waterburyct.portal.opengov.com/",
        "portal_url": "https://waterburyct.portal.opengov.com/",
        "last_updated": None,
        "note": "Public record search is disabled by the city (login required); legacy GIS only supports per-parcel MBL lookup.",
    },
    {
        "city": "Bridgeport",
        "slug": "bridgeport",
        "status": "coming_soon",
        "count": 0,
        "total_valuation": 0.0,
        "valued_count": 0,
        "date_min": None,
        "date_max": None,
        "source_name": "City of Bridgeport — Park City Portal (Tyler EnerGov)",
        "source_url": "https://selfservice.bridgeportct.gov/energovprod/selfservice",
        "portal_url": "https://selfservice.bridgeportct.gov/energovprod/selfservice",
        "last_updated": None,
        "note": "Portal enforces interactive browser verification (HTTP 403 on automated API calls); GIS Hub hosts parcel/address layers only.",
    },
]


def http_req(url: str, data: bytes | None = None, headers: dict[str, str] | None = None,
             timeout: int = 45, retries: int = 3) -> bytes:
    hdrs = {"User-Agent": UA}
    if headers:
        hdrs.update(headers)
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, data=data, headers=hdrs)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                if resp.status != 200:
                    raise RuntimeError(f"HTTP {resp.status} for {url}")
                return resp.read()
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"Request failed for {url}: {last}")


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


def tag_trades(permit_type: str, description: str, workclass: str = "") -> list[str]:
    text = f"{permit_type} {workclass} {description}".lower()
    tags = []
    for trade, pats in TRADE_PATTERNS.items():
        if any(re.search(p, text) for p in pats):
            tags.append(trade)
    ptype = f"{permit_type} {workclass}".lower()
    for pat, trade in TYPE_TRADE_HINTS:
        if re.search(pat, ptype) and trade not in tags:
            tags.append(trade)
    return [t for t in TRADES if t in tags]


def parse_val(cost) -> float | None:
    if cost in (None, ""):
        return None
    try:
        v = float(str(cost).replace(",", "").replace("$", "").strip())
        return round(v, 2) if v >= 0 else None
    except ValueError:
        return None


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
        data = json.loads(http_req(url, timeout=60).decode("utf-8"))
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
        use_type = clean_text(a.get("RECORD_TYPE_TYPE"))
        desc = clean_text(a.get("DESCRIPTION"))
        out.append({
            "city": "Hartford",
            "id": clean_text(a.get("RECORD_ID")),
            "date": issued.isoformat(),
            "address": clean_text(a.get("PROPERTY_ADDRESS")),
            "type": ptype,
            "use": use_type,
            "status": status,
            "desc": desc,
            "value": parse_val(a.get("Total_Construction_Cost")),
            "trades": tag_trades(ptype, desc, use_type),
        })
    meta = {
        "city": "Hartford",
        "slug": "hartford",
        "status": "live",
        "source_name": "City of Hartford Open Data — Building Permits (ArcGIS)",
        "source_url": HARTFORD_PORTAL,
        "portal_url": HARTFORD_PORTAL,
        "note": "Official City of Hartford issued building permits via public ArcGIS FeatureServer.",
        "raw_rows": len(rows),
    }
    return out, meta


# ---------------------------------------------------------------- Groton (Town of Groton EnerGov)
def _energov_payload(start: dt.date, end: dt.date, page_num: int, page_size: int = 100) -> bytes:
    return json.dumps({
        "Keyword": "", "ExactMatch": False, "SearchModule": 1, "FilterModule": 2, "SearchMainAddress": False,
        "PlanCriteria": {"PlanNumber": None, "PlanTypeId": None, "PlanWorkclassId": None, "PlanStatusId": None, "ProjectName": None, "ApplyDateFrom": None, "ApplyDateTo": None, "ExpireDateFrom": None, "ExpireDateTo": None, "CompleteDateFrom": None, "CompleteDateTo": None, "Address": None, "Description": None, "SearchMainAddress": False, "ContactId": None, "ParcelNumber": None, "TypeId": None, "WorkClassIds": None, "ExcludeCases": None, "EnableDescriptionSearch": False, "PageNumber": 0, "PageSize": 0, "SortBy": None, "SortAscending": False},
        "PermitCriteria": {
            "PermitNumber": None, "PermitTypeId": None, "PermitWorkclassId": None, "PermitStatusId": None,
            "ProjectName": None,
            "IssueDateFrom": f"{start.isoformat()}T00:00:00.000Z",
            "IssueDateTo": f"{(end + dt.timedelta(days=1)).isoformat()}T00:00:00.000Z",
            "Address": None, "Description": None, "ExpireDateFrom": None, "ExpireDateTo": None,
            "FinalDateFrom": None, "FinalDateTo": None, "ApplyDateFrom": None, "ApplyDateTo": None,
            "SearchMainAddress": False, "ContactId": None, "TypeId": None, "WorkClassIds": None,
            "ParcelNumber": None, "ExcludeCases": None, "EnableDescriptionSearch": False,
            "PageNumber": page_num, "PageSize": page_size, "SortBy": "IssueDate", "SortAscending": False,
        },
        "InspectionCriteria": {"Keyword": None, "ExactMatch": False, "Complete": None, "InspectionNumber": None, "InspectionTypeId": None, "InspectionStatusId": None, "RequestDateFrom": None, "RequestDateTo": None, "ScheduleDateFrom": None, "ScheduleDateTo": None, "Address": None, "SearchMainAddress": False, "ContactId": None, "TypeId": [], "WorkClassIds": [], "ParcelNumber": None, "DisplayCodeInspections": False, "ExcludeCases": [], "ExcludeFilterModules": [], "HiddenInspectionTypeIDs": None, "PageNumber": 0, "PageSize": 0, "SortBy": None, "SortAscending": False},
        "CodeCaseCriteria": {"CodeCaseNumber": None, "CodeCaseTypeId": None, "CodeCaseStatusId": None, "ProjectName": None, "OpenedDateFrom": None, "OpenedDateTo": None, "ClosedDateFrom": None, "ClosedDateTo": None, "Address": None, "ParcelNumber": None, "Description": None, "SearchMainAddress": False, "RequestId": None, "ExcludeCases": None, "ContactId": None, "EnableDescriptionSearch": False, "PageNumber": 0, "PageSize": 0, "SortBy": None, "SortAscending": False},
        "RequestCriteria": {"RequestNumber": None, "RequestTypeId": None, "RequestStatusId": None, "ProjectName": None, "EnteredDateFrom": None, "EnteredDateTo": None, "DeadlineDateFrom": None, "DeadlineDateTo": None, "CompleteDateFrom": None, "CompleteDateTo": None, "Address": None, "ParcelNumber": None, "SearchMainAddress": False, "PageNumber": 0, "PageSize": 0, "SortBy": None, "SortAscending": False},
        "BusinessLicenseCriteria": {"LicenseNumber": None, "LicenseTypeId": None, "LicenseClassId": None, "LicenseStatusId": None, "BusinessStatusId": None, "LicenseYear": None, "ApplicationDateFrom": None, "ApplicationDateTo": None, "IssueDateFrom": None, "IssueDateTo": None, "ExpirationDateFrom": None, "ExpirationDateTo": None, "HolderCompanyName": None, "HolderFirstName": None, "HolderLastName": None, "HolderMiddleName": None, "CompanyName": None, "DBA": None, "Address": None, "ParcelNumber": None, "SearchMainAddress": False, "PageNumber": 0, "PageSize": 0, "SortBy": None, "SortAscending": False},
        "ProfessionalLicenseCriteria": {"LicenseNumber": None, "HolderFirstName": None, "HolderMiddleName": None, "HolderLastName": None, "HolderCompanyName": None, "LicenseTypeId": None, "LicenseClassId": None, "LicenseStatusId": None, "IssueDateFrom": None, "IssueDateTo": None, "ExpirationDateFrom": None, "ExpirationDateTo": None, "ApplicationDateFrom": None, "ApplicationDateTo": None, "Address": None, "MainParcel": None, "SearchMainAddress": False, "ExcludeCases": None, "TypeId": None, "WorkClassIds": None, "ContactId": None, "PageNumber": 0, "PageSize": 0, "SortBy": None, "SortAscending": False},
        "LicenseCriteria": {"LicenseNumber": None, "LicenseTypeId": None, "LicenseClassId": None, "LicenseStatusId": None, "BusinessStatusId": None, "ApplicationDateFrom": None, "ApplicationDateTo": None, "IssueDateFrom": None, "IssueDateTo": None, "ExpirationDateFrom": None, "ExpirationDateTo": None, "SearchMainAddress": False, "CompanyName": None, "DBA": None, "Address": None, "ParcelNumber": None, "PageNumber": 0, "PageSize": 0, "SortBy": None, "SortAscending": False},
        "ProjectCriteria": {"ProjectNumber": None, "ProjectName": None, "Address": None, "ParcelNumber": None, "StartDateFrom": None, "StartDateTo": None, "ExpectedEndDateFrom": None, "ExpectedEndDateTo": None, "CompleteDateFrom": None, "CompleteDateTo": None, "Description": None, "SearchMainAddress": False, "ContactId": None, "PageNumber": 0, "PageSize": 0, "SortBy": None, "SortAscending": False},
        "ExcludeCases": None, "SortOrderList": [], "HiddenInspectionTypeIDs": None,
        "PageNumber": page_num, "PageSize": page_size, "SortBy": "IssueDate", "SortAscending": False,
    }).encode("utf-8")


def _groton_address(ent: dict) -> str:
    addr = ent.get("Address") or {}
    parts = [
        clean_text(addr.get("AddressLine1")),
        clean_text(addr.get("PreDirection")),
        clean_text(addr.get("AddressLine2")),
        clean_text(addr.get("StreetTypeName")),
        clean_text(addr.get("PostDirection")),
        clean_text(addr.get("UnitOrSuite")),
    ]
    street = " ".join(p for p in parts if p)
    village = clean_text(addr.get("AddressLine3"))
    city = clean_text(addr.get("City")) or "Groton"
    if street:
        if village and village.lower() != city.lower():
            return f"{street}, {village}"
        return street
    raw = clean_text(ent.get("AddressDisplay"))
    return re.sub(r"\s+Groton\s+CT\s+\d{5}$", "", raw, flags=re.I).strip()


def _fetch_groton_val(case_id: str) -> float | None:
    url = f"{GROTON_BASE}/api/energov/permits/permitdetail?id={urllib.parse.quote(case_id)}"
    hdrs = {
        "Accept": "application/json",
        "tenantId": GROTON_TENANT_ID,
        "tenantName": GROTON_TENANT_NAME,
    }
    try:
        raw = http_req(url, headers=hdrs, timeout=20, retries=2)
        res = json.loads(raw.decode("utf-8")).get("Result") or {}
        if res.get("ShowValue") is False:
            return None
        val = parse_val(res.get("Value"))
        return val if (val is not None and val > 0) else None
    except Exception:  # noqa: BLE001
        return None


def fetch_groton(start: dt.date, end: dt.date, cached_values: dict[str, float | None] | None = None) -> tuple[list[dict], dict]:
    hdrs = {
        "Content-Type": "application/json",
        "Accept": "application/json",
        "tenantId": GROTON_TENANT_ID,
        "tenantName": GROTON_TENANT_NAME,
    }
    raw_ents: list[dict] = []
    for page_num in range(1, 15):
        body = http_req(
            GROTON_BASE + "/api/energov/search/search",
            data=_energov_payload(start, end, page_num, 100),
            headers=hdrs,
            timeout=30,
            retries=3,
        )
        ents = (json.loads(body.decode("utf-8")).get("Result") or {}).get("EntityResults") or []
        if not ents:
            break
        for e in ents:
            iss_str = (e.get("IssueDate") or "")[:10]
            if not iss_str:
                continue
            try:
                iss = dt.date.fromisoformat(iss_str)
            except ValueError:
                continue
            if start <= iss <= end:
                raw_ents.append(e)
        last_iss = (ents[-1].get("IssueDate") or "")[:10]
        if last_iss and last_iss < start.isoformat():
            break
        if len(ents) < 100:
            break

    cached = cached_values or {}
    kept_ents = []
    for e in raw_ents:
        status = clean_text(e.get("CaseStatus"))
        if status.lower() in {"denied", "void", "voided", "withdrawn", "cancelled", "canceled"}:
            continue
        kept_ents.append(e)

    to_fetch: list[tuple[int, str]] = []
    values: list[float | None] = [None] * len(kept_ents)
    for idx, e in enumerate(kept_ents):
        pid = clean_text(e.get("CaseNumber"))
        if pid in cached:
            values[idx] = cached[pid]
        elif e.get("CaseId"):
            to_fetch.append((idx, e["CaseId"]))

    if to_fetch:
        with ThreadPoolExecutor(max_workers=3) as ex:
            fetched = list(ex.map(lambda item: _fetch_groton_val(item[1]), to_fetch))
        for (idx, _), val in zip(to_fetch, fetched):
            values[idx] = val

    out = []
    for e, val in zip(kept_ents, values):
        ptype = clean_text(e.get("CaseType"))
        workclass = clean_text(e.get("CaseWorkclass"))
        desc = clean_text(e.get("Description")) or workclass or ptype
        out.append({
            "city": "Groton",
            "id": clean_text(e.get("CaseNumber")),
            "date": (e.get("IssueDate") or "")[:10],
            "address": _groton_address(e),
            "type": ptype,
            "use": workclass,
            "status": clean_text(e.get("CaseStatus")),
            "desc": desc,
            "value": val,
            "trades": tag_trades(ptype, desc, workclass),
        })

    meta = {
        "city": "Groton",
        "slug": "groton",
        "status": "live",
        "source_name": "Town of Groton — Tyler EnerGov Online Permitting",
        "source_url": GROTON_BASE,
        "portal_url": GROTON_BASE,
        "note": "Official Town of Groton issued permits via public EnerGov Self-Service API (City of Groton uses separate PermitLink portal).",
        "raw_rows": len(raw_ents),
    }
    return out, meta


def dedupe(rows: list[dict]) -> tuple[list[dict], int]:
    seen_ids = set()
    seen_keys = set()
    out = []
    removed = 0
    for r in rows:
        city = r["city"].lower()
        pid = r["id"].lower()
        id_key = (city, pid) if pid else None
        addr_key = (city, re.sub(r"[^a-z0-9]", "", r["address"].lower()), r["date"],
                    r["type"].lower(), r["desc"].lower()[:60])
        if (id_key and id_key in seen_ids) or addr_key in seen_keys:
            removed += 1
            continue
        if id_key:
            seen_ids.add(id_key)
        seen_keys.add(addr_key)
        out.append(r)
    return out, removed


def summarize_city(meta: dict, rows: list[dict], updated_at: str) -> dict:
    total = sum((Decimal(str(r["value"])) for r in rows if r.get("value") is not None), Decimal("0"))
    valued = sum(1 for r in rows if r.get("value") is not None)
    return {
        "city": meta["city"],
        "slug": meta["slug"],
        "status": meta["status"],
        "count": len(rows),
        "total_valuation": float(total),
        "valued_count": valued,
        "date_min": min(r["date"] for r in rows) if rows else None,
        "date_max": max(r["date"] for r in rows) if rows else None,
        "source_name": meta["source_name"],
        "source_url": meta["source_url"],
        "portal_url": meta["portal_url"],
        "last_updated": updated_at,
        "note": meta.get("note", ""),
    }


def build_payload(
    permits: list[dict],
    city_summaries: list[dict],
    start: dt.date,
    end: dt.date,
    generated_at: str,
) -> dict:
    permits.sort(key=lambda p: (p["date"], p["city"], p["id"]), reverse=True)
    total = sum((Decimal(str(p["value"])) for p in permits if p.get("value") is not None), Decimal("0"))
    tc = Counter(t for p in permits for t in p.get("trades", []))
    cc = Counter(p["city"] for p in permits)
    live_count = sum(1 for c in city_summaries if c["status"] == "live" and c["count"] > 0)
    return {
        "title": "CT Permit Pulse",
        "source": "Official Connecticut Municipal Building Permit Portals",
        "source_url": "https://ctwebrescue.com/permit-pulse/",
        "generated_at": generated_at,
        "window_start": start.isoformat(),
        "window_end": end.isoformat(),
        "stats": {
            "count": len(permits),
            "live_cities": live_count,
            "total_cities": len(city_summaries),
            "total_valuation": float(total),
            "date_min": min(p["date"] for p in permits) if permits else None,
            "date_max": max(p["date"] for p in permits) if permits else None,
            "trade_counts": dict(tc.most_common()),
            "city_counts": dict(cc.most_common()),
            "untagged": sum(1 for p in permits if not p.get("trades")),
        },
        "cities": city_summaries,
        "permits": permits,
    }


def content_signature(d: dict) -> str:
    """Comparable content, ignoring generated_at / last_updated timestamps."""
    copy = json.loads(json.dumps(d))
    copy.pop("generated_at", None)
    for c in copy.get("cities", []):
        c.pop("last_updated", None)
    return json.dumps(copy, sort_keys=True, ensure_ascii=False)


def main() -> int:
    ap = argparse.ArgumentParser(description="Refresh CT Permit Pulse multi-city data")
    ap.add_argument("--days", type=int, default=30)
    ap.add_argument("--end", help="window end date YYYY-MM-DD (default: today, New York time)")
    ap.add_argument("--dry-run", action="store_true", help="fetch and report only; do not write")
    args = ap.parse_args()

    end = dt.date.fromisoformat(args.end) if args.end else dt.datetime.now(ZoneInfo("America/New_York")).date()
    start = end - dt.timedelta(days=args.days - 1)
    now_et = dt.datetime.now(ZoneInfo("America/New_York")).replace(tzinfo=None, microsecond=0).isoformat()

    old = json.load(open(OUT, encoding="utf-8")) if os.path.exists(OUT) else None
    old_by_city: dict[str, list[dict]] = {}
    old_city_meta: dict[str, dict] = {}
    if old:
        for p in old.get("permits", []):
            city = p.get("city") or "Hartford"
            old_by_city.setdefault(city, []).append({**p, "city": city})
        for c in old.get("cities", []):
            old_city_meta[c["city"]] = c

    groton_val_cache = {
        p["id"]: p.get("value")
        for p in old_by_city.get("Groton", [])
        if p.get("id") and p.get("value") is not None
    }

    live_fetchers = [
        ("Hartford", lambda: fetch_hartford(start, end)),
        ("Groton", lambda: fetch_groton(start, end, cached_values=groton_val_cache)),
    ]

    all_permits: list[dict] = []
    live_summaries: list[dict] = []
    any_fresh = False

    for city_name, fn in live_fetchers:
        try:
            rows, meta = fn()
            rows, removed = dedupe(rows)
            print(f"[refresh] {city_name}: raw {meta['raw_rows']}, kept {len(rows)}, deduped {removed}")
            if not rows:
                raise RuntimeError("0 rows returned")
            all_permits.extend(rows)
            live_summaries.append(summarize_city(meta, rows, now_et))
            any_fresh = True
        except Exception as exc:  # noqa: BLE001
            print(f"[refresh] WARNING {city_name} failed: {exc}", file=sys.stderr)
            prev_rows = old_by_city.get(city_name, [])
            if prev_rows:
                print(f"[refresh] {city_name}: keeping {len(prev_rows)} cached permits from previous run", file=sys.stderr)
                all_permits.extend(prev_rows)
                prev_meta = old_city_meta.get(city_name) or {
                    "city": city_name, "slug": city_name.lower().replace(" ", "-"),
                    "status": "live", "source_name": city_name, "source_url": "", "portal_url": "", "note": "",
                }
                summary = summarize_city(prev_meta, prev_rows, prev_meta.get("last_updated") or now_et)
                summary["note"] = (summary.get("note") or "") + " (Cached from prior run during temporary portal error.)"
                live_summaries.append(summary)

    if not all_permits:
        print("[refresh] ERROR: no permits available from any city; leaving permits-data.json unchanged", file=sys.stderr)
        return 1

    summary_by_name = {c["city"]: c for c in live_summaries}
    for cs in COMING_SOON_CITIES:
        summary_by_name[cs["city"]] = dict(cs)
    ordered_names = ["Hartford", "New Haven", "New London", "Groton", "Waterbury", "Bridgeport"]
    city_summaries = [summary_by_name[n] for n in ordered_names if n in summary_by_name]

    new = build_payload(all_permits, city_summaries, start, end, now_et)
    changed = old is None or content_signature(old) != content_signature(new)
    s = new["stats"]
    val_fmt = "{:,.2f}".format(s["total_valuation"])
    print(f"[refresh] TOTAL: {s['count']} permits across {s['live_cities']}/{s['total_cities']} live cities, "
          f"valuation USD {val_fmt}, issued {s['date_min']}..{s['date_max']}")
    print(f"[refresh] by city: {s['city_counts']}")
    print(f"[refresh] changed vs current file: {changed}")

    if args.dry_run:
        print("[refresh] dry run: nothing written")
    elif changed:
        with open(OUT, "w", encoding="utf-8") as fh:
            json.dump(new, fh, ensure_ascii=False, separators=(",", ":"))
        print(f"[refresh] wrote {OUT}")
    else:
        print("[refresh] unchanged: nothing written")

    gh_summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if gh_summary:
        with open(gh_summary, "a", encoding="utf-8") as fh:
            fh.write(f"### CT Permit Pulse refresh\n\n- Window: {start} to {end}\n- Total permits: {s['count']} "
                     f"({s['live_cities']}/{s['total_cities']} cities live)\n"
                     f"- Total valuation: USD {val_fmt}\n- Issued: {s['date_min']} to {s['date_max']}\n"
                     f"- By city: {s['city_counts']}\n- Data changed: {'yes' if changed else 'no'}\n")

    return 0 if any_fresh else 1


if __name__ == "__main__":
    sys.exit(main())
