"""Shared, unique and related notes. No database code here."""


def compare_notes(perfumes):
    all_notes = {
        p["scento_id"]: set().union(*p["notes"].values()) for p in perfumes
    }
    in_every = set.intersection(*all_notes.values())
    in_any = set().union(*all_notes.values())
    only_in = {
        pid: sorted(notes - set().union(*(o for i, o in all_notes.items() if i != pid)))
        for pid, notes in all_notes.items()
    }
    in_some = {n for n in in_any - in_every
               if sum(n in notes for notes in all_notes.values()) > 1}
    return {"shared_by_all": sorted(in_every),
            "shared_by_some": sorted(in_some),
            "only_in": only_in}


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


def differs(perfumes, field):
    values = [p[field] for p in perfumes]
    known = {v for v in values if v is not None}
    if len(known) > 1:
        return True
    if None in values:
        return None  # unknown is not the same as "no difference"
    return False
