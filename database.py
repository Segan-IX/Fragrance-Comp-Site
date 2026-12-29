"""Everything that talks to PostgreSQL."""
import psycopg
from psycopg.rows import dict_row


def connect():
    # The password is read from the PGPASSWORD environment variable.
    return psycopg.connect(dbname="perfume", user="postgres",
                           host="localhost", row_factory=dict_row)


def fetch(ids):
    with connect() as conn:
        perfumes = conn.execute(
            """SELECT p.scento_id, b.name AS brand, p.name, p.concentration,
                      p.family, p.release_year, p.label, p.source_url,
                      p.attribution, f.id AS formulation_id
               FROM public_perfumes p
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


def fetch_note_parents():
    """Return {note name: parent note name} for notes that have a parent."""
    with connect() as conn:
        rows = conn.execute(
            """SELECT child.name AS child, parent.name AS parent
               FROM notes child
               JOIN notes parent ON parent.id = child.parent_id"""
        ).fetchall()
    return {r["child"]: r["parent"] for r in rows}


SEARCH_SQL = """
WITH query AS (SELECT lower(unaccent(%(q)s)) AS q),
catalogue AS (
    SELECT p.id, p.scento_id, p.concentration, b.name AS brand, p.name,
           p.label, p.source_url, p.attribution,
           lower(unaccent(p.name)) AS n,
           lower(unaccent(b.name)) AS bn,
           lower(unaccent(b.name || ' ' || p.name)) AS full_name
    FROM public_perfumes p JOIN brands b ON b.id = p.brand_id
),
ranked AS (
    SELECT c.*,
        CASE
            WHEN c.n = q.q OR c.full_name = q.q THEN 1
            WHEN strpos(c.full_name, q.q) > 0 THEN 2
            WHEN EXISTS (
                SELECT 1 FROM formulations f
                JOIN formulation_notes fn ON fn.formulation_id = f.id
                JOIN notes nt ON nt.id = fn.note_id
                WHERE f.perfume_id = c.id AND lower(unaccent(nt.name)) = q.q
            ) THEN 3
            WHEN word_similarity(q.q, c.full_name) >= 0.5 THEN 4
        END AS tier,
        word_similarity(q.q, c.full_name) AS closeness
    FROM catalogue c CROSS JOIN query q
)
SELECT scento_id, brand, name, concentration, label, source_url,
       attribution, tier, count(*) OVER () AS total
FROM ranked
WHERE tier IS NOT NULL
ORDER BY tier, closeness DESC, brand, name
LIMIT %(limit)s
"""


FILTER_SQL = """
WITH matching AS (
    SELECT p.scento_id, b.name AS brand, p.name, p.concentration, p.family,
           p.label, p.source_url, p.attribution
    FROM public_perfumes p JOIN brands b ON b.id = p.brand_id
    WHERE (%(brands)s::text[] IS NULL OR lower(b.name) = ANY(%(brands)s))
      AND (%(concentrations)s::text[] IS NULL
           OR p.concentration = ANY(%(concentrations)s))
      AND (%(families)s::text[] IS NULL OR lower(p.family) = ANY(%(families)s))
      AND (%(notes)s::text[] IS NULL OR (
            SELECT count(DISTINCT n.id)
            FROM formulations f
            JOIN formulation_notes fn ON fn.formulation_id = f.id
            JOIN notes n ON n.id = fn.note_id
            WHERE f.perfume_id = p.id AND lower(n.name) = ANY(%(notes)s)
          ) >= %(needed)s)
)
SELECT *, count(*) OVER () AS total
FROM matching
ORDER BY brand, name, concentration
LIMIT %(limit)s OFFSET %(offset)s
"""
