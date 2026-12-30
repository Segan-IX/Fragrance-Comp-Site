"""Live lookups from the Scento Perfume API.

Scento's terms allow tools that read from the API and ask for answers to be cached.
They do not allow copying it wholesale into a competing catalogue, so nothing here
is written to the database: answers are kept in memory for an hour.
Terms: https://www.scento.com/terms-of-service#perfume-api
"""
import json
import re
import time
import unicodedata
import urllib.request
from urllib.parse import quote

BASE = "https://www.scento.com/api/perfume/v1"
KEEP = 3600          # seconds to reuse an answer
RETRY_AFTER = 300    # seconds to wait after a failed request
_cache = {}          # perfume id -> (expires at, result)


def _plain(text):
    text = unicodedata.normalize("NFKD", text or "")
    return re.sub(r"[^a-z0-9]", "", text.lower())


def _overlaps(a, b):
    a, b = _plain(a), _plain(b)
    return bool(a and b) and (a in b or b in a)


def read_answer(answer, perfume):
    """Keep what we show, or None if the answer is not clearly this perfume."""
    detail = answer.get("detail") or {}
    if detail.get("found") is False:
        return None
    if not (_overlaps(detail.get("name"), perfume["name"])
            and _overlaps(detail.get("house"), perfume["brand"])):
        return None
    theirs = _plain(detail.get("concentration"))
    if theirs and theirs != _plain(perfume["concentration"]):
        return None   # another strength of the same name
    wears = detail.get("wears") or {}
    page = (answer.get("scento_page") or {}).get("url") or ""
    return {
        "lede": answer.get("lede"),
        "year": detail.get("year"),
        "perfumer": detail.get("perfumer"),
        "seasons": wears.get("seasons") or [],
        "hours": wears.get("hours") or [],
        "url": page if page.startswith("https://www.scento.com/") else None,
        "cite": answer.get("cite") or "Scento Perfume API, scento.com",
    }


def _fetch(perfume_id):
    request = urllib.request.Request(
        f"{BASE}/perfumes/{quote(perfume_id, safe='')}",
        headers={"User-Agent": "EDC-perfume-comparison"})
    with urllib.request.urlopen(request, timeout=8) as response:
        return json.load(response)


def lookup(perfume, fetch=_fetch, now=time.time):
    key = perfume["scento_id"]
    if key in _cache and _cache[key][0] > now():
        return _cache[key][1]
    try:
        result, keep = read_answer(fetch(key), perfume), KEEP
    except (OSError, ValueError, AttributeError):
        result, keep = None, RETRY_AFTER   # the page works without it
    _cache[key] = (now() + keep, result)
    return result
