#!/usr/bin/env python3
"""No Hesitation Thursday Watch - checks the live Omny RSS feed for a new episode.

Stdlib port of /home/box/watchers/no_hesitation_watch.py. Seen episode GUIDs live in
scripts/no_hesitation_state.json. On the first run (no state) it records the current
episodes without alerting. A new episode is written to GITHUB_STEP_SUMMARY and, if the
optional GROK_WEBHOOK_URL env var is set, POSTed as JSON (Authorization: Bearer
GROK_WEBHOOK_SECRET when set). The state file is only rewritten when there is something
new to record, so once a Thursday episode is found later runs that day stay quiet.

Usage: python3 scripts/no_hesitation_watch.py [--dry-run]
Prints JSON: {"new": [...], "first_run": bool} or {"error": "..."}.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime

HERE = os.path.dirname(os.path.abspath(__file__))
STATE = os.path.join(HERE, "no_hesitation_state.json")
FEED_URL = "https://www.omnycontent.com/d/playlist/e73c998e-6e60-432f-8610-ae210140c5b1/a0e21216-353c-4e39-bdda-b328012336f1/78e8f564-f3b4-4855-a209-b32801233d5a/podcast.rss"
ITUNES_NS = {"itunes": "http://www.itunes.com/dtds/podcast-1.0.dtd"}
FALLBACK_URL = "https://podcasts.apple.com/us/podcast/id1830012718"


def parse_minutes(dur):
    if not dur:
        return 0
    if dur.isdigit():
        return round(int(dur) / 60)
    parts = [int(p) for p in dur.split(":") if p.isdigit()]
    if len(parts) == 3:
        return round((parts[0] * 3600 + parts[1] * 60 + parts[2]) / 60)
    if len(parts) == 2:
        return round((parts[0] * 60 + parts[1]) / 60)
    return 0


def post_webhook(payload: dict) -> str:
    url = os.environ.get("GROK_WEBHOOK_URL", "").strip()
    if not url:
        return "no GROK_WEBHOOK_URL secret set; skipped webhook"
    headers = {"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"}
    secret = os.environ.get("GROK_WEBHOOK_SECRET", "").strip()
    if secret:
        headers["Authorization"] = f"Bearer {secret}"
    req = urllib.request.Request(url, data=json.dumps(payload).encode("utf-8"), headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return f"webhook POST status {resp.status}"
    except urllib.error.HTTPError as exc:
        return f"webhook POST failed: HTTP {exc.code}"
    except Exception as exc:  # noqa: BLE001
        return f"webhook POST failed: {exc}"


def write_summary(text: str) -> None:
    path = os.environ.get("GITHUB_STEP_SUMMARY")
    if path:
        with open(path, "a", encoding="utf-8") as fh:
            fh.write(text)


def set_output(name: str, value: str) -> None:
    path = os.environ.get("GITHUB_OUTPUT")
    if path:
        with open(path, "a", encoding="utf-8") as fh:
            fh.write(f"{name}={value}\n")


def main() -> int:
    ap = argparse.ArgumentParser(description="No Hesitation new-episode watch")
    ap.add_argument("--dry-run", action="store_true", help="do not write state or POST to the webhook")
    ap.add_argument("--state", default=STATE)
    args = ap.parse_args()
    set_output("new_found", "false")
    try:
        req = urllib.request.Request(FEED_URL, headers={"User-Agent": "Mozilla/5.0"})
        root = ET.fromstring(urllib.request.urlopen(req, timeout=30).read())
        items = root.findall("./channel/item")[:5]
        prev = json.load(open(args.state, encoding="utf-8")) if os.path.exists(args.state) else {}
        seen = set(prev.get("seen_guids", [])) if os.path.exists(args.state) else None
        guids = [item.findtext("guid") or item.findtext("title") or "" for item in items]
        new = []
        if seen is not None:
            for item, gid in zip(items, guids):
                if gid and gid not in seen:
                    pub = item.findtext("pubDate") or ""
                    try:
                        rel_utc = parsedate_to_datetime(pub).strftime("%Y-%m-%dT%H:%M:%SZ")
                    except Exception:  # noqa: BLE001
                        rel_utc = pub
                    desc = re.sub(r"<[^>]+>", " ", item.findtext("description") or "")
                    desc = re.sub(r"\s+", " ", desc).strip()[:600]
                    new.append({
                        "title": item.findtext("title") or "",
                        "released_utc": rel_utc,
                        "url": item.findtext("link") or FALLBACK_URL,
                        "minutes": parse_minutes(item.findtext("itunes:duration", namespaces=ITUNES_NS)),
                        "description": desc,
                        "guid": gid,
                    })
        updated = sorted(set(prev.get("seen_guids", [])) | set(g for g in guids if g))
        state_changed = seen is None or updated != sorted(prev.get("seen_guids", []))
        if state_changed and not args.dry_run:
            prev["seen_guids"] = updated
            with open(args.state, "w", encoding="utf-8") as fh:
                json.dump(prev, fh, indent=2)
                fh.write("\n")
        print(json.dumps({"new": new, "first_run": seen is None, "state_changed": state_changed}))
    except Exception as ex:  # noqa: BLE001
        print(json.dumps({"error": str(ex)}))
        write_summary(f"### No Hesitation Thursday Watch\n\n⚠️ Feed check failed: {ex}\n")
        return 0

    if new:
        set_output("new_found", "true")
        md = ["### 🎙️ New No Hesitation episode", ""]
        for ep in new:
            md.append(f"- **[{ep['title']}]({ep['url']})** — released {ep['released_utc']}, {ep['minutes']} min")
            if ep["description"]:
                md.append(f"  - {ep['description']}")
        write_summary("\n".join(md) + "\n")
        payload = {"source": "no-hesitation-watch", "title": "New No Hesitation episode",
                   "message": " | ".join(ep["title"] for ep in new), "new": new}
        print("dry run: webhook not sent" if args.dry_run else post_webhook(payload), file=sys.stderr)
    elif seen is None:
        write_summary("### No Hesitation Thursday Watch\n\nFirst run: recorded current episodes, no alert.\n")
    else:
        write_summary("### No Hesitation Thursday Watch\n\nNo new episode yet.\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
