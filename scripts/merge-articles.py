#!/usr/bin/env python3
"""Merge data/articles.json (52 curated articles with Japanese fields)
with data/articles_raw.json (110 raw metadata entries) into a single
data/articles.json containing all 110 articles.

Curated articles keep their Japanese title_ja / summary_ja / tags.
New articles (not in curated set) get:
  - title_ja = title_en (English title shown as-is, no unverified Japanese)
  - summary_ja = "" (no unverified summary; spec §4.4)
  - tags = raw tags (English, from blog listing)
  - featured = false (only the 10 curated ones are featured)
  - content_type = "mixed"
"""

from __future__ import annotations

import json
import re
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CURATED_PATH = REPO / "data" / "articles.json"
RAW_PATH = REPO / "data" / "articles_raw.json"
OUT_PATH = REPO / "data" / "articles.json"
RID_PATH = REPO / "data" / "rids.json"   # registry: article id -> rid (never shrinks)

SLUG_RE = re.compile(r"[^a-z0-9]+")


def slugify(title: str) -> str:
    return SLUG_RE.sub("-", title.lower()).strip("-")


def load_rids() -> dict[str, int]:
    if not RID_PATH.exists():
        return {}
    with open(RID_PATH, encoding="utf-8") as f:
        return json.load(f)


def assign_rids(articles: list[dict], registry: dict[str, int]) -> int:
    """Give every article a rid. A rid, once assigned, is never changed or reused:
    the registry keeps entries even when an article is removed, and new rids
    continue from the largest value ever assigned. Returns the number of new rids."""
    new = 0
    next_rid = max(registry.values(), default=0) + 1
    for a in articles:
        aid = a["id"]
        if aid not in registry:
            registry[aid] = next_rid
            next_rid += 1
            new += 1
        a["rid"] = registry[aid]
    return new


def main() -> None:
    with open(CURATED_PATH, encoding="utf-8") as f:
        curated = json.load(f)
    with open(RAW_PATH, encoding="utf-8") as f:
        raw = json.load(f)
    registry = load_rids()

    curated_by_slug = {a["id"]: a for a in curated}

    merged: list[dict] = []
    seen_ids: set[str] = set()

    # 1. Start with curated articles (keep all Japanese fields).
    for a in curated:
        merged.append(a)
        seen_ids.add(a["id"])

    # 2. Add raw articles not already in the curated set.
    added = 0
    for r in raw:
        # Try to match by slug == id, or by URL.
        candidate_id = r["slug"]
        if candidate_id in seen_ids:
            continue
        # Also skip if URL already present.
        if any(a["url"] == r["url"] for a in merged):
            continue

        merged.append({
            "id": candidate_id,
            "type": "blog",
            "source": "At Peace Parents",
            "author": "Casey Ehrlich",
            "published_at": r["published_at"],
            "title_en": r["title_en"],
            "title_ja": r["title_en"],  # English title shown as-is (no unverified JP)
            "url": r["url"],
            "summary_ja": "",  # No unverified Japanese summary (spec §4.4)
            "source_tags": [],
            "tags": r["tags"],  # English tags from blog listing
            "content_type": "mixed",
            "featured": False,
        })
        seen_ids.add(candidate_id)
        added += 1

    merged.sort(key=lambda a: a.get("published_at") or "")

    new_rids = assign_rids(merged, registry)
    with open(RID_PATH, "w", encoding="utf-8") as f:
        json.dump(dict(sorted(registry.items(), key=lambda kv: kv[1])), f, ensure_ascii=False, indent=2)
        f.write("\n")

    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(merged, f, ensure_ascii=False, indent=2)

    featured = sum(1 for a in merged if a.get("featured"))
    with_summary = sum(1 for a in merged if a.get("summary_ja"))
    print(f"Total articles: {len(merged)}")
    print(f"Featured: {featured}")
    print(f"With Japanese summary: {with_summary}")
    print(f"Newly added from raw: {added}")
    print(f"New rids assigned: {new_rids} (registry size {len(registry)})")
    print(f"Written: {OUT_PATH}")


if __name__ == "__main__":
    main()
