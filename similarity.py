"""Similarity scoring. Change the weights here."""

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


def accord_similarity(a, b):
    """Share of the main accords the two have in common."""
    first, second = set(a.get("accords") or []), set(b.get("accords") or [])
    if not first or not second:
        return None
    return len(first & second) / len(first | second)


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
        "accords": accord_similarity(a, b),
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
