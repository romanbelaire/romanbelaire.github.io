#!/usr/bin/env python3
"""Build data/blog.json from the Substack RSS feeds (standard library only).

Browsers can't read Substack's feeds directly (no CORS headers), so this runs
on a schedule (see .github/workflows/update-blog.yml) and the site reads the
resulting same-origin JSON file instead.

If one feed is unreachable, that source's previous posts are kept, so a
temporary Substack hiccup never empties the blog section.
"""
import html
import json
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

SOURCES = [
    {"key": "romanbelaire",     "name": "Roman Belaire",       "site": "https://romanbelaire.substack.com"},
    {"key": "takebackyourdata", "name": "Take Back Your Data", "site": "https://takebackyourdata.substack.com"},
]
OUT = Path(__file__).resolve().parent.parent / "data" / "blog.json"
KEEP_PER_SOURCE = 12
CONTENT_NS = "{http://purl.org/rss/1.0/modules/content/}"
UA = "Mozilla/5.0 (compatible; romanbelaire.github.io blog builder)"


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/rss+xml, application/xml"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def plain(text, limit=240):
    text = re.sub(r"<[^>]+>", " ", html.unescape(text or ""))
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > limit:
        text = text[:limit].rsplit(" ", 1)[0].rstrip(",;:") + "…"
    return text


def parse(source, xml_bytes):
    channel = ET.fromstring(xml_bytes).find("channel")
    posts = []
    for item in channel.findall("item"):
        link = (item.findtext("link") or "").strip()
        title = (item.findtext("title") or "").strip()
        if not link.startswith("https://") or not title:
            continue
        try:
            date = parsedate_to_datetime(item.findtext("pubDate")).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        except (TypeError, ValueError):
            continue
        summary = plain(item.findtext("description")) or plain(item.findtext(CONTENT_NS + "encoded"))
        enclosure = item.find("enclosure")
        image = None
        if enclosure is not None and (enclosure.get("type") or "").startswith("image/"):
            url = enclosure.get("url") or ""
            image = url if url.startswith("https://") else None
        posts.append({
            "title": title,
            "link": link,
            "date": date,
            "summary": summary,
            "image": image,
            "source": source["key"],
        })
    return posts[:KEEP_PER_SOURCE]


def main():
    previous = []
    if OUT.exists():
        try:
            previous = json.loads(OUT.read_text(encoding="utf-8")).get("posts", [])
        except (ValueError, OSError):
            pass

    posts, failed = [], []
    for source in SOURCES:
        try:
            got = parse(source, fetch(source["site"] + "/feed"))
            if not got:
                raise ValueError("feed contained no usable posts")
            posts += got
            print(f"{source['key']}: {len(got)} posts")
        except Exception as exc:  # network, XML, empty feed
            failed.append(source["key"])
            kept = [p for p in previous if p.get("source") == source["key"]]
            posts += kept
            print(f"{source['key']}: FAILED ({exc}); keeping {len(kept)} previous posts", file=sys.stderr)

    if len(failed) == len(SOURCES):
        sys.exit("all feeds failed; leaving blog.json untouched")

    posts.sort(key=lambda p: p["date"], reverse=True)
    data = {
        "sources": {s["key"]: {"name": s["name"], "url": s["site"]} for s in SOURCES},
        "posts": posts,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    new_text = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    if not OUT.exists() or OUT.read_text(encoding="utf-8") != new_text:
        OUT.write_text(new_text, encoding="utf-8")
        print(f"wrote {OUT} ({len(posts)} posts)")
    else:
        print("no changes")


if __name__ == "__main__":
    main()
