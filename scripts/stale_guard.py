#!/usr/bin/env python3
"""Dispatch the daily refresh when the catalogue itself is stale.

The question is not "when did the workflow last run". A cron that fires eight hours late,
or does not fire, leaves the site serving prices older than the reader is told. The guard
reads the data's own newest real read (data/products.json -> newest verifiedAt) and
dispatches when that is older than MAX_AGE_HOURS, or when there is no recorded read at all.
The stamps are noon-UTC rounded (apply-recheck writes checkedAt + 'T12:00:00Z'), so the
24-hour window is measured from the stamp the data carries, not from the minute of the read.

Idempotent: a queued or running refresh means the repair is already on its way, so the
guard dispatches nothing.

    python3 scripts/stale_guard.py --selftest    # offline, no network, no token
    python3 scripts/stale_guard.py --check       # print the decision, dispatch nothing
    python3 scripts/stale_guard.py --dispatch    # dispatch when stale (needs GITHUB_TOKEN)
"""
from __future__ import annotations

import datetime
import json
import os
import sys
import urllib.error
import urllib.request

REPO = os.environ.get("GITHUB_REPOSITORY", "NxEG/kanz-express")
API = os.environ.get("GUARD_API_BASE", "https://api.github.com")  # overridden in tests only
WORKFLOW = "daily.yml"
REF = os.environ.get("GITHUB_REF_NAME", "main")
DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "products.json")
MAX_AGE_HOURS = 24
BUSY = {"queued", "in_progress", "waiting", "requested", "pending"}


def newest_read(path: str = DATA) -> str | None:
    """The newest verifiedAt in the catalogue, or None when nothing carries one."""
    try:
        data = json.load(open(path, encoding="utf-8"))
    except (OSError, ValueError):
        return None
    stamps = [p.get("verifiedAt") for p in data.get("products", []) if p.get("verifiedAt")]
    return max(stamps) if stamps else None


def age_hours(stamp: str | None, now: datetime.datetime) -> float | None:
    if not stamp:
        return None
    try:
        then = datetime.datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    except ValueError:
        return None
    if then.tzinfo is None:
        then = then.replace(tzinfo=datetime.timezone.utc)
    return (now - then).total_seconds() / 3600.0


def decide(stamp: str | None, now: datetime.datetime, runs: list[dict], max_age_hours: int = MAX_AGE_HOURS) -> tuple[str, str]:
    """(action, reason). action is 'dispatch' or 'skip'."""
    if any(r.get("status") in BUSY for r in runs):
        return "skip", "a refresh is already queued or running"
    age = age_hours(stamp, now)
    if age is None:
        return "dispatch", "no recorded read date in the catalogue"
    if age > max_age_hours:
        return "dispatch", "newest recorded read is %.1fh old (limit %dh)" % (age, max_age_hours)
    return "skip", "newest recorded read is %.1fh old (limit %dh)" % (age, max_age_hours)


def http_json(url: str, token: str, method: str = "GET", body: dict | None = None):
    req = urllib.request.Request(url, method=method)
    req.add_header("Authorization", "Bearer " + token)
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        req.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(req, data=data, timeout=30) as r:
        raw = r.read()
        return json.loads(raw) if raw.strip() else {}


def recent_runs(token: str) -> list[dict]:
    url = f"{API}/repos/{REPO}/actions/workflows/{WORKFLOW}/runs?per_page=5"
    return http_json(url, token).get("workflow_runs", [])


def dispatch(token: str) -> None:
    url = f"{API}/repos/{REPO}/actions/workflows/{WORKFLOW}/dispatches"
    http_json(url, token, method="POST", body={"ref": REF})


def selftest() -> int:
    now = datetime.datetime(2027, 1, 1, 12, 0, tzinfo=datetime.timezone.utc)
    cases = [
        ("fresh 2h", "2027-01-01T10:00:00Z", [], "skip"),
        ("stale 25h", "2026-12-31T11:00:00Z", [], "dispatch"),
        ("stale 40h", "2026-12-30T20:00:00Z", [], "dispatch"),
        ("no date at all", None, [], "dispatch"),
        ("empty string", "", [], "dispatch"),
        ("fresh but a run is in progress", "2027-01-01T11:00:00Z", [{"status": "in_progress"}], "skip"),
        ("stale but a run is queued", "2026-12-31T00:00:00Z", [{"status": "queued"}], "skip"),
        ("stale and the last run finished", "2026-12-31T00:00:00Z", [{"status": "completed"}], "dispatch"),
        ("exactly at the limit", "2026-12-31T12:00:00Z", [], "skip"),
        ("a minute past the limit", "2026-12-31T11:58:00Z", [], "dispatch"),
        ("unparseable date", "not-a-date", [], "dispatch"),
    ]
    bad = 0
    for name, stamp, runs, want in cases:
        got, why = decide(stamp, now, runs)
        ok = got == want
        bad += 0 if ok else 1
        print(("ok   " if ok else "FAIL ") + f"{name}: {got} ({why})")
    print(f"{len(cases) - bad}/{len(cases)} cases pass")
    return 1 if bad else 0


def main() -> int:
    mode = sys.argv[1] if len(sys.argv) > 1 else "--check"
    if mode == "--selftest":
        return selftest()
    now = datetime.datetime.now(datetime.timezone.utc)
    stamp = newest_read()
    if mode == "--check":
        action, why = decide(stamp, now, [])
        print(f"catalogue newest read: {stamp or 'none'} -> {action} ({why})")
        return 0
    if mode != "--dispatch":
        print("usage: --selftest | --check | --dispatch")
        return 2
    token = os.environ.get("GITHUB_TOKEN")
    if not token:
        print("GITHUB_TOKEN is not set")
        return 2
    runs = recent_runs(token)
    action, why = decide(stamp, now, runs)
    print(f"catalogue newest read: {stamp or 'none'} -> {action} ({why})")
    if action == "dispatch":
        dispatch(token)
        print(f"dispatched {WORKFLOW} on {REF}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
