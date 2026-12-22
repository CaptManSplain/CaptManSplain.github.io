#!/usr/bin/env python3
"""Crypto Price Watch - checks BTC, ETH, SOL and XRP on Kraken's public ticker (no API keys).

Alerts when a price crosses a set level or moves sharply over the last 24 hours.
The 24h change compares the last trade with the hourly candle that opened ~24h ago
(Kraken public OHLC). Writes alerts to GITHUB_STEP_SUMMARY and, if the optional
GROK_WEBHOOK_URL env var is set, POSTs a JSON payload (Authorization: Bearer
GROK_WEBHOOK_SECRET when that is set too). Always exits 0 after a completed check.

Usage: python3 scripts/crypto_price_watch.py [--dry-run]
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo

TICKER_URL = "https://api.kraken.com/0/public/Ticker?pair=XBTUSD,ETHUSD,SOLUSD,XRPUSD"
OHLC_URL = "https://api.kraken.com/0/public/OHLC?pair={pair}&interval=60"
UA = "Mozilla/5.0 (compatible; CryptoPriceWatch/1.0)"

# symbol, label, Kraken ticker key candidates, thresholds
COINS = [
    {"symbol": "BTC", "pair": "XBTUSD", "keys": ["XXBTZUSD", "XBTUSD"],
     "down": [44400, 42450, 40703], "up": [47500, 51100], "move_pct": 3.0, "box": (44400, 47500)},
    {"symbol": "ETH", "pair": "ETHUSD", "keys": ["XETHZUSD", "ETHUSD"],
     "down": [1400], "up": [1550], "move_pct": 4.0},
    {"symbol": "SOL", "pair": "SOLUSD", "keys": ["SOLUSD"],
     "down": [54.50], "up": [61.00], "move_pct": 4.5},
    {"symbol": "XRP", "pair": "XRPUSD", "keys": ["XXRPZUSD", "XRPUSD"],
     "down": [0.70], "up": [0.79], "move_pct": 3.5},
]


def get_json(url: str, retries: int = 3) -> dict:
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            if data.get("error"):
                raise RuntimeError(f"Kraken error: {data['error']}")
            return data["result"]
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"GET failed for {url}: {last}")


def pick(result: dict, keys: list[str]) -> str | None:
    for k in keys:
        if k in result:
            return k
    return None


def price_24h_ago(pair: str, keys: list[str]) -> float | None:
    result = get_json(OHLC_URL.format(pair=pair))
    key = pick(result, keys)
    if not key:
        return None
    target = time.time() - 86400
    rows = [r for r in result[key] if float(r[0]) <= target]
    if not rows:
        return None
    return float(rows[-1][1])  # open of the hourly candle covering 24h ago


def fmt(v: float) -> str:
    return f"${v:,.4f}".rstrip("0").rstrip(".") if v < 1 else f"${v:,.2f}"


def check(coin: dict, ticker: dict) -> dict:
    key = pick(ticker, coin["keys"])
    if not key:
        raise RuntimeError(f"{coin['symbol']}: pair not in Kraken ticker response")
    last = float(ticker[key]["c"][0])
    alerts = []
    for level in sorted(coin["down"], reverse=True):
        if last <= level:
            alerts.append(f"at or below {fmt(level)}")
    for level in sorted(coin["up"]):
        if last >= level:
            alerts.append(f"at or above {fmt(level)}")
    ref = price_24h_ago(coin["pair"], coin["keys"])
    change = (last - ref) / ref * 100 if ref else None
    if change is not None and abs(change) >= coin["move_pct"]:
        alerts.append(f"24h move {change:+.2f}% (threshold ±{coin['move_pct']}%)")
    return {"symbol": coin["symbol"], "price": last, "price_24h_ago": ref, "change_24h_pct": change,
            "alerts": alerts}


def post_webhook(payload: dict) -> str:
    url = os.environ.get("GROK_WEBHOOK_URL", "").strip()
    if not url:
        return "no GROK_WEBHOOK_URL secret set; skipped webhook"
    headers = {"Content-Type": "application/json", "User-Agent": UA}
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


def main() -> int:
    ap = argparse.ArgumentParser(description="Kraken public crypto price watch")
    ap.add_argument("--dry-run", action="store_true", help="never POST to the webhook")
    args = ap.parse_args()
    now_et = datetime.now(ZoneInfo("America/New_York"))
    stamp = now_et.strftime("%Y-%m-%d %I:%M %p ET")
    try:
        ticker = get_json(TICKER_URL)
        results = [check(c, ticker) for c in COINS]
    except Exception as exc:  # noqa: BLE001
        msg = f"Crypto Price Watch could not read Kraken at {stamp}: {exc}"
        print(msg, file=sys.stderr)
        write_summary(f"### Crypto Price Watch\n\n⚠️ {msg}\n")
        return 0

    triggered = [r for r in results if r["alerts"]]
    lines = [f"{r['symbol']}: {fmt(r['price'])}"
             + (f" (24h {r['change_24h_pct']:+.2f}%)" if r["change_24h_pct"] is not None else "")
             + (" -> " + "; ".join(r["alerts"]) if r["alerts"] else " -> no alert")
             for r in results]
    print(f"Crypto Price Watch {stamp}")
    for line in lines:
        print("  " + line)

    if triggered:
        md = [f"### 🚨 Crypto Price Watch alert ({stamp})", ""]
        md += [f"- **{r['symbol']}** {fmt(r['price'])}: " + "; ".join(r["alerts"]) for r in triggered]
        md += ["", "All prices checked:", ""] + [f"- {line}" for line in lines]
        write_summary("\n".join(md) + "\n")
        payload = {
            "source": "crypto-price-watch",
            "checked_at_et": now_et.isoformat(timespec="seconds"),
            "title": "Crypto Price Watch alert",
            "message": " | ".join(f"{r['symbol']} {fmt(r['price'])}: " + "; ".join(r["alerts"]) for r in triggered),
            "alerts": triggered,
            "all": results,
        }
        print("  " + ("dry run: webhook not sent" if args.dry_run else post_webhook(payload)))
    else:
        write_summary(f"### Crypto Price Watch ({stamp})\n\nNo thresholds triggered.\n\n"
                      + "\n".join(f"- {line}" for line in lines) + "\n")
        print("  No thresholds triggered.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
