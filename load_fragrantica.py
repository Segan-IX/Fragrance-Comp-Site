"""Add, or remove, the Fragrantica dataset from Kaggle.

    python load_fragrantica.py path\\to\\Kaggle_Fragrantica.zip
    python load_fragrantica.py --remove

Dataset: https://www.kaggle.com/datasets/olgagmiufana1/fragrantica-com-fragrance-dataset
Licence: CC BY-NC-SA 4.0, so non-commercial use only. Keep the download out of Git.

Only facts are read: brand, name, year, gender, notes, accords and perfumers.
Ratings, review text and photos are never stored. A rating count is used in one place,
to choose between two entries with the same name.
"""
import csv
import io
import re
import sys
import unicodedata
import zipfile
from pathlib import Path

from database import connect

SOURCE = "Fragrantica dataset"
ATTRIBUTION = ("Fragrantica.com Fragrance Dataset by olgagmiufana1, via Kaggle - "
               "https://www.kaggle.com/datasets/olgagmiufana1/"
               "fragrantica-com-fragrance-dataset")
LICENCE = "CC BY-NC-SA 4.0"

# Their spelling on the left, the name already in the database on the right
BRANDS = {
    "al-haramain-perfumes": "Al Haramain", "goutal": "Annick Goutal",
    "alfred-dunhill": "Dunhill", "floris": "Floris London",
    "kayali-fragrances": "Kayali", "by-kilian": "Kilian Paris",
    "lacoste-fragrances": "Lacoste", "lattafa-perfumes": "Lattafa",
    "maison-martin-margiela": "Maison Margiela Fragrances",
    "nicolai-parfumeur-createur": "Nicolaï", "paco-rabanne": "Rabanne",
    "roja-dove": "Roja Parfums", "sospiro-perfumes": "Sospiro",
}
NOTES = {
    "whiskey": "Whisky", "licorice": "Liquorice", "gurjan balsam": "Gurjum Balsam",
    "carrot seeds": "Carrot seed", "pine needles": "Pine Needle",
    "goji berries": "Goji berry", "panacotta": "Panna cotta",
}
CONCENTRATION = re.compile(
    r"(?:^|-)(eau-de-parfum|eau-de-toilette|eau-de-cologne|extrait-de-parfum)(?=-|$)")
STRENGTH_IN_NAME = re.compile(
    r"\s+(eau de parfum|eau de toilette|eau de cologne|extrait de parfum|extrait)\b", re.I)
EVERYDAY = ("eau-de-parfum", "eau-de-toilette", "eau-de-cologne")
SMALL = {"de", "du", "des", "la", "le", "les", "of", "the", "and", "pour", "et", "en",
         "for", "a", "au", "aux", "di", "del", "da"}


def plain(text):
    text = unicodedata.normalize("NFKD", text or "")
    return re.sub(r"[^a-z0-9]", "", text.encode("ascii", "ignore").decode().lower())


def title(slug):
    """Turn "terre-d-hermes" into "Terre d'Hermes"."""
    words, glue = [], ""
    for i, word in enumerate(w for w in re.split(r"[-\s]+", slug.strip()) if w):
        if word in ("d", "l"):
            glue = (word if i else word.upper()) + "'"
            continue
        if word == "s" and words:
            words[-1] += "'s"
            continue
        if re.fullmatch(r"ii|iii|iv|vi|vii|viii|ix|xx", word):
            word = word.upper()
        elif word not in SMALL or (i == 0 and not glue):
            word = word[:1].upper() + word[1:]
        words.append(glue + word)
        glue = ""
    return " ".join(words) or slug


def listed(text):
    return list(dict.fromkeys(x.strip() for x in (text or "").split(",") if x.strip()))


def parse(row):
    """One line of the file as the facts we keep, or None if it is incomplete."""
    slug = row["Perfume"].strip().lower()
    concentration = None
    found = CONCENTRATION.search(slug)
    if found:
        rest = (slug[:found.start()] + slug[found.end():]).strip("-")
        if rest:
            slug = rest
            concentration = found[1].replace("extrait-de-parfum", "extrait")
    notes = {level: listed(row[column]) for level, column in
             (("top", "Top"), ("middle", "Middle"), ("base", "Base"))}
    accords = list(dict.fromkeys(
        row[f"mainaccord{i}"].strip() for i in range(1, 6)
        if (row[f"mainaccord{i}"] or "").strip()))
    number = re.search(r"-(\d+)\.html$", row["url"])
    if not (number and row["Brand"] and slug and accords and any(notes.values())):
        return None
    year = (row["Year"] or "").strip()
    return {
        "id": f"fra-{number[1]}", "url": row["url"],
        "brand_slug": row["Brand"].strip().lower(), "name": title(slug),
        "concentration": concentration,
        "year": int(year) if year.isdigit() and 1700 <= int(year) <= 2026 else None,
        "gender": row["Gender"] if row["Gender"] in ("women", "men", "unisex") else None,
        "notes": notes, "accords": accords,
        "perfumers": [title(p) for p in (row["Perfumer1"], row["Perfumer2"])
                      if p and p.strip().lower() not in ("", "unknown")],
        "popularity": int(row["Rating Count"] or 0)
        if (row["Rating Count"] or "").isdigit() else 0,
    }


def read_file(path):
    path = Path(path)
    if path.suffix.lower() == ".zip":
        with zipfile.ZipFile(path) as archive:
            name = next(n for n in archive.namelist() if n.endswith("fra_cleaned.csv"))
            data = archive.read(name)
    else:
        data = path.read_bytes()
    text = data.decode("cp1252")
    return list(csv.DictReader(io.StringIO(text, newline=""), delimiter=";"))


def overlap(a, b):
    a, b = set(map(plain, a)), set(map(plain, b))
    return len(a & b) / len(a | b) if a | b else 0


def match(entries, ours):
    """Split the file into extra detail for perfumes we have, and new perfumes.

    entries: parsed rows, brand already named as we name it.
    ours: {(brand, name): [{"id", "concentration", "notes"}]} for Scento's records.
    """
    # File our records under the name without its strength too, so that
    # "Sauvage Eau de Parfum" is found under "Sauvage"
    index = {}
    for (brand, _), records in ours.items():
        for p in records:
            short = plain(STRENGTH_IN_NAME.sub("", p["name"]))
            for name in dict.fromkeys((plain(p["name"]), short)):
                index.setdefault((brand, name), []).append(p)

    enrich, new, seen = {}, [], set()
    # Entries that state their strength go first, so they claim the right record
    for e in sorted(entries, key=lambda e: (e["concentration"] is None,
                                            -e["popularity"], e["id"])):
        brand, name = plain(e["brand"]), plain(e["name"])
        full = (brand, name, e["concentration"], e["gender"])
        if full in seen:
            continue
        seen.add(full)
        same_name = index.get((brand, name), [])
        strength = e["concentration"]
        ending = re.search(r"\s+(parfum|elixir|extrait)$", e["name"], re.I)
        if not same_name and not strength and ending:
            # "X Elixir" may be filed as "X" with the strength "elixir"
            strength = ending[1].lower()
            same_name = index.get((brand, plain(e["name"][:ending.start()])), [])
        free = [p for p in same_name if p["id"] not in enrich]
        hit = None
        if strength:
            hit = next((p for p in free if p["concentration"] == strength), None)
        elif free:
            every = [n for level in e["notes"].values() for n in level]
            best = max(free, key=lambda p: overlap(every, p["notes"]))
            if overlap(every, best["notes"]) >= 0.5 or (
                    len(same_name) == 1 and best["concentration"] in EVERYDAY):
                hit = best
            elif len(free) > 1:
                continue   # can't tell which it is, and adding it would look doubled
        if hit:
            enrich[hit["id"]] = e
        else:
            new.append(e)
    return enrich, new


def remove(conn):
    row = conn.execute("SELECT id FROM sources WHERE name = %s", (SOURCE,)).fetchone()
    if not row:
        return 0
    source = {"s": row["id"]}
    mine = "SELECT id FROM perfumes WHERE source_id = %(s)s"
    count = conn.execute(f"SELECT count(*) AS n FROM ({mine}) x", source).fetchone()["n"]
    conn.execute("DELETE FROM extra_details WHERE source_id = %(s)s", source)
    conn.execute("DELETE FROM perfume_accords")   # only this dataset has accords
    conn.execute(f"DELETE FROM perfume_perfumers WHERE added_by = %(s)s "
                 f"OR perfume_id IN ({mine})", source)
    conn.execute(f"DELETE FROM audit_logs WHERE perfume_id IN ({mine})", source)
    conn.execute(f"DELETE FROM formulation_notes WHERE formulation_id IN "
                 f"(SELECT id FROM formulations WHERE perfume_id IN ({mine}))", source)
    conn.execute(f"DELETE FROM formulations WHERE perfume_id IN ({mine})", source)
    conn.execute("DELETE FROM perfumes WHERE source_id = %(s)s", source)
    for table, used in (("brands", "perfumes WHERE brand_id"),
                        ("notes", "formulation_notes WHERE note_id"),
                        ("perfumers", "perfume_perfumers WHERE perfumer_id")):
        conn.execute(f"DELETE FROM {table} t WHERE added_by = %(s)s AND NOT EXISTS "
                     f"(SELECT 1 FROM {used} = t.id)", source)
    conn.execute("DELETE FROM sources WHERE id = %(s)s", source)
    return count


class Names:
    """Ids of brands, notes or perfumers, matched without regard to capitals."""

    def __init__(self, conn, table, source):
        self.conn, self.table, self.source = conn, table, source
        self.ids = {plain(r["name"]) or r["name"]: (r["id"], r["name"]) for r in
                    conn.execute(f"SELECT id, name FROM {table}").fetchall()}

    def get(self, name):
        key = plain(name) or name
        if key not in self.ids:
            new = self.conn.execute(
                f"INSERT INTO {self.table} (name, added_by) VALUES (%s, %s) RETURNING id",
                (name, self.source)).fetchone()["id"]
            self.ids[key] = (new, name)
        return self.ids[key][0]


def load(conn, rows):
    source = conn.execute(
        "INSERT INTO sources (name, attribution, licence) VALUES (%s, %s, %s) "
        "RETURNING id", (SOURCE, ATTRIBUTION, LICENCE)).fetchone()["id"]
    brands = Names(conn, "brands", source)
    notes = Names(conn, "notes", source)
    people = Names(conn, "perfumers", source)

    aliases = {plain(k): v for k, v in BRANDS.items()}
    entries = []
    for row in rows:
        e = parse(row)
        if e:
            known = brands.ids.get(plain(aliases.get(plain(e["brand_slug"]),
                                                     e["brand_slug"])))
            e["brand"] = (known[1] if known else
                          aliases.get(plain(e["brand_slug"]), title(e["brand_slug"])))
            for level, names in e["notes"].items():
                e["notes"][level] = [NOTES.get(n, n[:1].upper() + n[1:]) for n in names]
            entries.append(e)

    ours = {}
    for r in conn.execute(
            """SELECT p.id, p.name, p.concentration, b.name AS brand,
                      array_remove(array_agg(n.name), NULL) AS notes
               FROM perfumes p JOIN brands b ON b.id = p.brand_id
               LEFT JOIN formulations f ON f.perfume_id = p.id
               LEFT JOIN formulation_notes fn ON fn.formulation_id = f.id
               LEFT JOIN notes n ON n.id = fn.note_id
               GROUP BY p.id, b.name ORDER BY p.id""").fetchall():
        ours.setdefault((plain(r["brand"]), plain(r["name"])), []).append(r)

    enrich, new = match(entries, ours)

    cur = conn.cursor()
    cur.executemany(
        """INSERT INTO perfumes (brand_id, scento_id, name, concentration, source_id,
               source_url, collected_on, publication_status)
           VALUES (%s, %s, %s, %s, %s, %s, CURRENT_DATE, 'published')""",
        [(brands.get(e["brand"]), e["id"], e["name"], e["concentration"],
          source, e["url"]) for e in new])
    ids = {r["scento_id"]: r["id"] for r in conn.execute(
        "SELECT id, scento_id FROM perfumes WHERE source_id = %s", (source,)).fetchall()}
    cur.executemany("INSERT INTO formulations (perfume_id) VALUES (%s)",
                    [(ids[e["id"]],) for e in new])
    forms = {r["perfume_id"]: r["id"] for r in conn.execute(
        "SELECT id, perfume_id FROM formulations").fetchall()}
    cur.executemany(
        """INSERT INTO formulation_notes (formulation_id, note_id, position)
           VALUES (%s, %s, %s) ON CONFLICT DO NOTHING""",
        [(forms[ids[e["id"]]], notes.get(n), level)
         for e in new for level, names in e["notes"].items() for n in names])

    both = [(ids[e["id"]], e) for e in new] + list(enrich.items())
    cur.executemany(
        "INSERT INTO extra_details VALUES (%s, %s, %s, %s)",
        [(pid, source, e["gender"], e["year"]) for pid, e in both])
    cur.executemany(
        "INSERT INTO perfume_accords VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
        [(pid, accord, rank) for pid, e in both
         for rank, accord in enumerate(e["accords"], 1)])
    # Perfumers only where none is recorded already
    credited = {r["perfume_id"] for r in conn.execute(
        "SELECT DISTINCT perfume_id FROM perfume_perfumers").fetchall()}
    cur.executemany(
        """INSERT INTO perfume_perfumers (perfume_id, perfumer_id, added_by)
           VALUES (%s, %s, %s) ON CONFLICT DO NOTHING""",
        [(pid, people.get(name), source) for pid, e in both if pid not in credited
         for name in e["perfumers"]])
    return len(new), len(enrich), len(rows) - len(new) - len(enrich)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sql = (Path(__file__).parent / "add_fragrantica.sql").read_text(encoding="utf-8")
    rows = None if sys.argv[1] == "--remove" else read_file(sys.argv[1])
    with connect() as conn:
        # One transaction: it all happens, or nothing does
        conn.execute(sql.replace("BEGIN;", "").replace("COMMIT;", ""))
        removed = remove(conn)   # a second run starts clean
        if rows is None:
            print(f"Removed {removed} perfumes and the extra details")
            return
        added, enriched, skipped = load(conn, rows)
    print(f"Added {added} perfumes, gave extra detail to {enriched} you already had, "
          f"skipped {skipped} duplicates or incomplete lines")


if __name__ == "__main__":
    main()
