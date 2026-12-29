from itertools import combinations

import psycopg
from fastapi import FastAPI, HTTPException, Query
from psycopg.rows import dict_row

app = FastAPI(title="Perfume comparison")


def connect():
    # The password is read from the PGPASSWORD environment variable.
    return psycopg.connect(dbname="perfume", user="postgres",
                           host="localhost", row_factory=dict_row)


def fetch(ids):
    with connect() as conn:
        perfumes = conn.execute(
            """SELECT p.scento_id, b.name AS brand, p.name, p.concentration,
                      p.family, p.release_year, f.id AS formulation_id
               FROM perfumes p
               JOIN brands b ON b.id = p.brand_id
               JOIN LATERAL (
                   SELECT id FROM formulations
                   WHERE perfume_id = p.id
                   ORDER BY effective_from DESC NULLS LAST, id DESC
                   LIMIT 1
               ) f ON TRUE
               WHERE %(ids)s::text[] IS NULL OR p.scento_id = ANY(%(ids)s)""",
            {"ids": ids},
        ).fetchall()
        notes = conn.execute(
            """SELECT fn.formulation_id, fn.position, n.name
               FROM formulation_notes fn
               JOIN notes n ON n.id = fn.note_id
               WHERE fn.formulation_id = ANY(%s)
               ORDER BY n.name""",
            ([p["formulation_id"] for p in perfumes],),
        ).fetchall()

    by_formulation = {}
    for n in notes:
        by_formulation.setdefault(n["formulation_id"], []).append(n)

    for p in perfumes:
        own = by_formulation.get(p.pop("formulation_id"), [])
        p["notes"] = {
            position: [n["name"] for n in own if n["position"] == position]
            for position in ("top", "middle", "base")
        }
    if ids is None:
        return perfumes
    # Keep the order the user asked for
    return sorted(perfumes, key=lambda p: ids.index(p["scento_id"]))


def compare_notes(perfumes):
    all_notes = {
        p["scento_id"]: set().union(*p["notes"].values()) for p in perfumes
    }
    in_every = set.intersection(*all_notes.values())
    in_any = set().union(*all_notes.values())
    only_in = {
        pid: sorted(
            notes - set().union(*(o for i, o in all_notes.items() if i != pid)))
        for pid, notes in all_notes.items()
    }
    in_some = {n for n in in_any - in_every
               if sum(n in notes for notes in all_notes.values()) > 1}
    return {"shared_by_all": sorted(in_every),
            "shared_by_some": sorted(in_some),
            "only_in": only_in}


def fetch_note_parents():
    """Return {note name: parent note name} for notes that have a parent."""
    with connect() as conn:
        rows = conn.execute(
            """SELECT child.name AS child, parent.name AS parent
               FROM notes child
               JOIN notes parent ON parent.id = child.parent_id"""
        ).fetchall()
    return {r["child"]: r["parent"] for r in rows}


def related_notes(perfumes, parents):
    """Different notes from the same family that appear across the perfumes."""
    families = {}
    for p in perfumes:
        for note in set().union(*p["notes"].values()):
            family = parents.get(note, note)
            found = families.setdefault(family, {})
            found.setdefault(p["scento_id"], []).append(note)

    related = []
    for family, by_perfume in sorted(families.items()):
        names = {n for notes in by_perfume.values() for n in notes}
        if len(by_perfume) > 1 and len(names) > 1:
            related.append({"family": family,
                            "notes": {i: sorted(n) for i, n in by_perfume.items()}})
    return related


# Weights from the product brief
WEIGHTS = {"notes": 0.35, "accords": 0.30, "family": 0.20,
           "concentration": 0.10, "release": 0.05}
RELATED_CREDIT = 0.5  # a related note counts as half a match (provisional)


def note_similarity(a, b, parents):
    """Jaccard similarity, with partial credit for related notes."""
    a_notes = set().union(*a["notes"].values())
    b_notes = set().union(*b["notes"].values())
    if not a_notes or not b_notes:
        return None
    exact = len(a_notes & b_notes)
    a_left = [parents.get(n, n) for n in a_notes - b_notes]
    b_left = [parents.get(n, n) for n in b_notes - a_notes]
    related = sum(min(a_left.count(f), b_left.count(f)) for f in set(a_left))
    total = len(a_notes) + len(b_notes) - exact - related
    return (exact + RELATED_CREDIT * related) / total


def same(a, b, field):
    if a[field] is None or b[field] is None:
        return None
    return 1.0 if a[field] == b[field] else 0.0


def release_similarity(a, b):
    if a["release_year"] is None or b["release_year"] is None:
        return None
    gap = abs(a["release_year"] - b["release_year"])
    return max(0.0, 1 - gap / 20)  # provisional: 20 years apart scores 0


def similarity(a, b, parents):
    scores = {
        "notes": note_similarity(a, b, parents),
        "accords": None,  # no accord data yet
        "family": same(a, b, "family"),
        "concentration": same(a, b, "concentration"),
        "release": release_similarity(a, b),
    }
    available = {k: v for k, v in scores.items() if v is not None}
    result = {"perfumes": [a["scento_id"], b["scento_id"]], "score": None,
              "weight_used": 0, "parts": {}}
    if "notes" not in available:
        return result  # not enough evidence without notes
    weight = sum(WEIGHTS[k] for k in available)
    score = sum(WEIGHTS[k] * v for k, v in available.items()) / weight
    result["score"] = round(score * 100)
    result["weight_used"] = round(weight * 100)
    result["parts"] = {k: round(v, 2) for k, v in available.items()}
    return result


def differs(perfumes, field):
    values = [p[field] for p in perfumes]
    known = {v for v in values if v is not None}
    if len(known) > 1:
        return True
    if None in values:
        return None  # unknown is not the same as "no difference"
    return False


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
                        for f in ("brand", "concentration", "family", "release_year")},
        "notes": compare_notes(found),
        "related_notes": related_notes(found, parents),
        "similarity": [similarity(a, b, parents)
                       for a, b in combinations(found, 2)],
    }


@app.get("/similar/{perfume_id}")
def similar(perfume_id: str, limit: int = Query(10, ge=1, le=50)):
    perfumes = fetch(None)
    target = next((p for p in perfumes if p["scento_id"] == perfume_id), None)
    if target is None:
        raise HTTPException(404, f"Not found: {perfume_id}")

    parents = fetch_note_parents()
    matches = []
    for other in perfumes:
        if other is target:
            continue
        result = similarity(target, other, parents)
        if result["score"] is not None:
            matches.append({"scento_id": other["scento_id"],
                            "brand": other["brand"], "name": other["name"],
                            "score": result["score"],
                            "weight_used": result["weight_used"],
                            "parts": result["parts"]})
    matches.sort(key=lambda m: (-m["score"], -
                 m["parts"]["notes"], m["scento_id"]))
    return {"perfume": {"brand": target["brand"], "name": target["name"]},
            "note": "Algorithmic estimate, not a measure of how they smell",
            "similar": matches[:limit]}
