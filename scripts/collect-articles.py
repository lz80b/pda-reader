#!/usr/bin/env python3
"""Collect At Peace Parents blog metadata from the listing pages.

Fetches https://www.atpeaceparents.com/blog?page=N (N=1..5) and extracts
for each article: slug, title_en, url, published_at (YYYY-MM-DD), tags.

Output: data/articles_raw.json  (one object per article, no Japanese fields)

This is collection-only tooling, separate from the static site.
"""

from __future__ import annotations

import json
import re
import sys
import urllib.request
from urllib.error import URLError, HTTPError

BASE = "https://www.atpeaceparents.com"
PAGES = 5

MONTHS = {
    "Jan": "01", "Feb": "02", "Mar": "03", "Apr": "04",
    "May": "05", "Jun": "06", "Jul": "07", "Aug": "08",
    "Sep": "09", "Oct": "10", "Nov": "11", "Dec": "12",
}

TITLE_RE = re.compile(
    r'<a class="h3 blog-listing__title" href="([^"]+)">([^<]+)</a>'
)
DATE_RE = re.compile(
    r'<span class="blog-listing__date"[^>]*>(\w{3}) (\d{1,2}), (\d{4})</span>'
)
TAG_RE = re.compile(r'<a class="tag"[^>]*>([^<]+)</a>')


UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)


def fetch(page: int) -> str:
    url = f"{BASE}/blog?page={page}" if page > 1 else f"{BASE}/blog"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.read().decode("utf-8", errors="replace")
    except (HTTPError, URLError) as exc:
        print(f"ERROR: failed to fetch page {page}: {exc}", file=sys.stderr)
        sys.exit(1)


def parse_page(html: str) -> list[dict]:
    articles: list[dict] = []
    seen: set[str] = set()

    # Split into entries: each entry starts at a title link and ends before
    # the next title link (or end of page).
    title_matches = list(TITLE_RE.finditer(html))
    for i, m in enumerate(title_matches):
        href = m.group(1)
        title = m.group(2).strip()
        slug = href.removeprefix("/blog/")
        if slug in seen:
            continue
        seen.add(slug)

        end = title_matches[i + 1].start() if i + 1 < len(title_matches) else len(html)
        entry = html[m.start():end]

        date_m = DATE_RE.search(entry)
        published_at = ""
        if date_m:
            mon, day, year = date_m.group(1), date_m.group(2), date_m.group(3)
            published_at = f"{year}-{MONTHS[mon]}-{int(day):02d}"

        tags = [t.strip() for t in TAG_RE.findall(entry)]

        articles.append({
            "slug": slug,
            "title_en": title,
            "url": BASE + href,
            "published_at": published_at,
            "tags": tags,
        })

    return articles


def main() -> None:
    all_articles: list[dict] = []
    for p in range(1, PAGES + 1):
        html = fetch(p)
        arts = parse_page(html)
        print(f"page {p}: {len(arts)} articles", file=sys.stderr)
        all_articles.extend(arts)

    # Deduplicate by slug across pages (should not happen, but be safe).
    unique: dict[str, dict] = {}
    for a in all_articles:
        unique[a["slug"]] = a
    all_articles = list(unique.values())
    all_articles.sort(key=lambda a: a.get("published_at") or "")

    out_path = "data/articles_raw.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(all_articles, f, ensure_ascii=False, indent=2)

    dated = sum(1 for a in all_articles if a["published_at"])
    print(f"\nTotal unique articles: {len(all_articles)}", file=sys.stderr)
    print(f"With dates: {dated}", file=sys.stderr)
    print(f"Written: {out_path}", file=sys.stderr)


if __name__ == "__main__":
    main()
