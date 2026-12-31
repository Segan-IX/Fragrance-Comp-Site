"""The web addresses. Run with: python -m uvicorn main:app --reload"""
import time
from itertools import combinations
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles

from comparison import compare_notes, differs, related_notes
from database import (FILTER_SQL, SEARCH_SQL, connect, fetch,
                      fetch_brands, fetch_facets,
                      fetch_note_parents, fetch_notes,
                      fetch_perfumers)
from scento_api import lookup
from similarity import similarity

app = FastAPI(title="Perfume database")


_everything = (0, None, None)


def everything():
    """All perfumes and note parents, re-read at most once a minute."""
    global _everything
    if _everything[0] < time.time():
        _everything = (time.time() + 60, fetch(None), fetch_note_parents())
    return _everything[1], _everything[2]


@app.get("/compare")
def compare(perfumes: str = Query(examples=["creed-aventus,ysl-libre"])):
    ids = [i.strip() for i in perfumes.split(",") if i.strip()]
    if not 2 <= len(ids) <= 4 or len(set(ids)) != len(ids):
        raise HTTPException(400, "Choose 2 to 4 different perfumes")

    found = fetch(ids)
    missing = set(ids) - {p["scento_id"] for p in found}
    if missing:
        raise HTTPException(404, f"Not found: {', '.join(sorted(missing))}")

    parents = fetch_note_parents()
    return {
        "perfumes": found,
        "differences": {f: differs(found, f)
                        for f in ("brand", "concentration", "family",
                                  "release_year", "gender")},
        "notes": compare_notes(found),
        "related_notes": related_notes(found, parents),
        "similarity": [similarity(a, b, parents)
                       for a, b in combinations(found, 2)],
    }


@app.get("/similar/{perfume_id}")
def similar(perfume_id: str, limit: int = Query(10, ge=1, le=50)):
    perfumes, parents = everything()
    target = next((p for p in perfumes if p["scento_id"] == perfume_id), None)
    if target is None:
        raise HTTPException(404, f"Not found: {perfume_id}")

    matches = []
    for other in perfumes:
        if other is target:
            continue
        result = similarity(target, other, parents)
        if result["score"] is not None:
            matches.append({"scento_id": other["scento_id"],
                            "brand": other["brand"], "name": other["name"],
                            "concentration": other["concentration"],
                            "family": other["family"],
                            "label": other["label"],
                            "source_url": other["source_url"],
                            "attribution": other["attribution"],
                            "score": result["score"],
                            "weight_used": result["weight_used"],
                            "parts": result["parts"]})
    matches.sort(key=lambda m: (-m["score"], -m["parts"]["notes"],
                                -m["weight_used"], m["scento_id"]))
    return {"perfume": {key: target[key] for key in
                        ("brand", "name", "label", "source_url", "attribution")},
            "note": "Algorithmic estimate, not a measure of how they smell",
            "similar": matches[:limit]}


MATCH_TYPES = {1: "exact", 2: "name or brand", 3: "note", 4: "close spelling"}


@app.get("/search")
def search(q: str = Query(min_length=2, max_length=100),
           limit: int = Query(20, ge=1, le=50)):
    with connect() as conn:
        rows = conn.execute(SEARCH_SQL, {"q": q.strip(), "limit": limit}).fetchall()
    total = rows[0]["total"] if rows else 0
    for row in rows:
        row["match"] = MATCH_TYPES[row.pop("tier")]
        del row["total"]
    return {"query": q, "total": total, "results": rows}


def as_list(text):
    """Turn "Vanilla, Musk" into ["vanilla", "musk"], or None if empty."""
    items = list(dict.fromkeys(
        i.strip().lower() for i in (text or "").split(",") if i.strip()
    ))
    return items or None


@app.get("/filter")
def filter_perfumes(
    brand: str | None = None,
    concentration: str | None = None,
    family: str | None = None,
    notes: str | None = None,
    gender: str | None = None,
    accord: str | None = None,
    match: Literal["all", "any"] = "all",
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=50),
):
    wanted = as_list(notes)
    params = {
        "brands": as_list(brand),
        "concentrations": as_list(concentration),
        "families": as_list(family),
        "notes": wanted,
        "genders": as_list(gender),
        "accords": as_list(accord),
        "needed": len(wanted) if wanted and match == "all" else 1,
        "limit": limit,
        "offset": (page - 1) * limit,
    }
    with connect() as conn:
        rows = conn.execute(FILTER_SQL, params).fetchall()
    total = rows[0]["total"] if rows else 0
    for row in rows:
        del row["total"]
    return {"total": total, "page": page, "results": rows}


@app.get("/perfume/{perfume_id}")
def profile(perfume_id: str):
    found = fetch([perfume_id])
    if not found:
        raise HTTPException(404, f"Not found: {perfume_id}")
    return found[0]


@app.get("/live/{perfume_id}")
def live(perfume_id: str):
    """Extra detail asked of Scento at the time of viewing. Never stored."""
    found = fetch([perfume_id])   # only perfumes we publish can be looked up
    if not found:
        raise HTTPException(404, f"Not found: {perfume_id}")
    if perfume_id.startswith("fra-"):   # not a Scento record
        return {"live": None}
    return {"live": lookup(found[0])}


@app.get("/facets")
def facets():
    return fetch_facets()


@app.get("/brands")
def brands():
    return fetch_brands()


@app.get("/notes")
def notes():
    return fetch_notes()


@app.get("/perfumers")
def perfumers():
    return fetch_perfumers()


# The public pages. Keep this last so the addresses above take priority.
app.mount("/", StaticFiles(directory="static", html=True), name="site")
