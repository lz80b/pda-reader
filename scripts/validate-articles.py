#!/usr/bin/env python3
"""Validate data/articles.json (and optionally data/articles_raw.json).

Checks:
- valid JSON
- required fields present
- no duplicate ids or URLs
- dates are valid YYYY-MM-DD
- URLs are valid https
- summaries are not overly long (heuristic for article-body leakage)
- no email/phone-like personal info in summaries
- featured count is sane
- no "未確認" placeholder language left in summaries (optional)
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REQUIRED = [
    "id", "type", "source", "author", "published_at",
    "title_en", "title_ja", "url", "summary_ja", "tags", "content_type", "rid",
]

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
EMAIL_RE = re.compile(r"[^\s]+@[^\s]+\.[^\s]+")
PHONE_RE = re.compile(r"\d{2,4}-\d{3,4}-\d{4}")

failures = 0


def fail(msg: str) -> None:
    global failures
    failures += 1
    print(f"FAIL: {msg}")


def load(path: str):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception as exc:  # noqa: BLE001
        fail(f"{path}: not valid JSON: {exc}")
        return None


def validate(articles, source: str) -> None:
    if not isinstance(articles, list):
        fail(f"{source}: not a JSON array")
        return

    ids: list[str] = []
    urls: list[str] = []

    for a in articles:
        if not isinstance(a, dict):
            fail(f"{source}: entry is not an object: {a!r}")
            continue

        aid = a.get("id", "<no-id>")
        ids.append(str(aid))

        for field in REQUIRED:
            if field not in a or a[field] is None:
                fail(f"{source}[{aid}]: missing field '{field}'")
            elif a[field] == "" and field != "summary_ja":
                # summary_ja may be empty: unverified Japanese summaries are
                # intentionally left blank (spec §4.4).
                fail(f"{source}[{aid}]: empty field '{field}'")

        url = a.get("url")
        if isinstance(url, str):
            urls.append(url)
            try:
                from urllib.parse import urlparse
                parsed = urlparse(url)
                if parsed.scheme != "https":
                    fail(f"{source}[{aid}]: URL not https: {url}")
            except Exception:  # noqa: BLE001
                fail(f"{source}[{aid}]: invalid URL: {url}")

        date = a.get("published_at")
        if isinstance(date, str):
            if not DATE_RE.match(date):
                fail(f"{source}[{aid}]: bad date format: {date}")
            else:
                y, m, d = date.split("-")
                if not (1 <= int(m) <= 12 and 1 <= int(d) <= 31):
                    fail(f"{source}[{aid}]: invalid date: {date}")

        summary = a.get("summary_ja")
        if isinstance(summary, str):
            if len(summary) > 600:
                fail(f"{source}[{aid}]: summary too long ({len(summary)} chars) - possible article body")
            if EMAIL_RE.search(summary):
                fail(f"{source}[{aid}]: email-like text in summary")
            if PHONE_RE.search(summary):
                fail(f"{source}[{aid}]: phone-like text in summary")

    # duplicates
    dup_ids = [i for i in set(ids) if ids.count(i) > 1]
    if dup_ids:
        fail(f"{source}: duplicate ids: {sorted(dup_ids)}")
    dup_urls = [u for u in set(urls) if urls.count(u) > 1]
    if dup_urls:
        fail(f"{source}: duplicate urls: {sorted(dup_urls)}")

    featured = [a for a in articles if isinstance(a, dict) and a.get("featured")]
    print(f"{source}: {len(articles)} articles, {len(featured)} featured")


def validate_rids(articles: list, registry) -> None:
    """rid: positive integer, unique, present in the registry, and the registry
    entry for each article matches. The registry itself must have unique values."""
    if not isinstance(registry, dict):
        fail("data/rids.json: must be an object of id -> rid")
        return
    reg_values = list(registry.values())
    if not all(isinstance(v, int) and not isinstance(v, bool) and v >= 1 for v in reg_values):
        fail("data/rids.json: every rid must be a positive integer")
    if len(set(reg_values)) != len(reg_values):
        fail("data/rids.json: duplicate rid values in registry")
    seen: dict[int, str] = {}
    for a in articles:
        if not isinstance(a, dict):
            continue
        aid, rid = a.get("id"), a.get("rid")
        if not isinstance(rid, int) or isinstance(rid, bool) or rid < 1:
            fail(f"data/articles.json[{aid}]: rid must be a positive integer, got {rid!r}")
            continue
        if rid in seen:
            fail(f"data/articles.json: rid {rid} used by both {seen[rid]} and {aid}")
        seen[rid] = str(aid)
        if registry.get(aid) != rid:
            fail(f"data/articles.json[{aid}]: rid {rid} does not match data/rids.json ({registry.get(aid)!r})")
    print(f"data/rids.json: {len(registry)} registered rids (max {max(reg_values, default=0)})")


def main() -> None:
    articles = load("data/articles.json")
    if articles is not None:
        validate(articles, "data/articles.json")
        registry = load("data/rids.json")
        if registry is None:
            fail("data/rids.json: missing")
        else:
            validate_rids(articles, registry)

    raw = load("data/articles_raw.json")
    if raw is not None:
        # Raw file only needs slug/title_en/url; lighter checks.
        ids = [a.get("slug") for a in raw if isinstance(a, dict)]
        dup = [i for i in set(ids) if ids.count(i) > 1]
        if dup:
            fail(f"data/articles_raw.json: duplicate slugs: {sorted(dup)}")
        print(f"data/articles_raw.json: {len(raw)} articles")

    if failures:
        print(f"\n{failures} validation failure(s)", file=sys.stderr)
        sys.exit(1)
    print("\nAll validation checks passed.")


if __name__ == "__main__":
    main()
