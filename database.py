"""Everything that talks to PostgreSQL."""
import os

import psycopg
from psycopg.rows import dict_row


def connect():
    # A hosted site sets DATABASE_URL. On your own computer it is not set, and the
    # password is read from the PGPASSWORD environment variable.
    url = os.environ.get("DATABASE_URL")
    if url:
        return psycopg.connect(url, row_factory=dict_row)
    return psycopg.connect(dbname="perfume", user="postgres",
                           host="localhost", row_factory=dict_row)


def fetch(ids):
    with connect() as conn:
        perfumes = conn.execute(
            """SELECT p.scento_id, b.name AS brand, p.name, p.concentration,
                      p.family, p.label, p.source_url,
                      p.attribution, f.id AS formulation_id,
                      COALESCE(p.release_year, x.release_year) AS release_year,
                      x.gender,
                      CASE WHEN s.id <> p.source_id THEN s.attribution END AS extra_from,
                      ARRAY(SELECT a.accord FROM perfume_accords a
                            WHERE a.perfume_id = p.id ORDER BY a.rank) AS accords
               FROM public_perfumes p
               JOIN brands b ON b.id = p.brand_id
               JOIN LATERAL (
                   SELECT id FROM formulations
                   WHERE perfume_id = p.id
                   ORDER BY effective_from DESC NULLS LAST, id DESC
                   LIMIT 1
               ) f ON TRUE
               LEFT JOIN extra_details x ON x.perfume_id = p.id
               LEFT JOIN sources s ON s.id = x.source_id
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
    with connect() as conn:
        credits = conn.execute(
            """SELECT p.scento_id, m.name
               FROM perfume_perfumers pp
               JOIN perfumers m ON m.id = pp.perfumer_id
               JOIN public_perfumes p ON p.id = pp.perfume_id
               WHERE %(ids)s::text[] IS NULL OR p.scento_id = ANY(%(ids)s)
               ORDER BY m.name""", {"ids": ids}).fetchall()
    by_perfume = {}
    for c in credits:
        by_perfume.setdefault(c["scento_id"], []).append(c["name"])
    for p in perfumes:
        p["perfumers"] = by_perfume.get(p["scento_id"], [])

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
with_note AS MATERIALIZED (
    SELECT f.perfume_id FROM notes nt
    JOIN formulation_notes fn ON fn.note_id = nt.id
    JOIN formulations f ON f.id = fn.formulation_id
    WHERE lower(unaccent(nt.name)) = (SELECT q FROM query)
),
catalogue AS MATERIALIZED (
    SELECT p.id, p.scento_id, p.concentration, p.family, b.name AS brand, p.name,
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
            WHEN c.id IN (SELECT perfume_id FROM with_note) THEN 3
            WHEN word_similarity(q.q, c.full_name) >= 0.5 THEN 4
        END AS tier,
        word_similarity(q.q, c.full_name) AS closeness
    FROM catalogue c CROSS JOIN query q
)
SELECT scento_id, brand, name, concentration, family, label, source_url,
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
      AND (%(genders)s::text[] IS NULL OR EXISTS (
            SELECT 1 FROM extra_details x
            WHERE x.perfume_id = p.id AND x.gender = ANY(%(genders)s)))
      AND (%(accords)s::text[] IS NULL OR EXISTS (
            SELECT 1 FROM perfume_accords a
            WHERE a.perfume_id = p.id AND a.accord = ANY(%(accords)s)))
)
SELECT *, count(*) OVER () AS total
FROM matching
ORDER BY brand, name, concentration
LIMIT %(limit)s OFFSET %(offset)s
"""


def fetch_brands():
    with connect() as conn:
        return conn.execute(
            """SELECT b.name, b.country, b.founded, b.about, count(*) AS perfumes
               FROM brands b JOIN public_perfumes p ON p.brand_id = b.id
               GROUP BY b.id ORDER BY lower(b.name)"""
        ).fetchall()


def fetch_notes():
    with connect() as conn:
        return conn.execute(
            """SELECT n.name, n.material_family, n.smell,
                      count(DISTINCT p.id) AS perfumes
               FROM notes n
               JOIN formulation_notes fn ON fn.note_id = n.id
               JOIN formulations f ON f.id = fn.formulation_id
               JOIN public_perfumes p ON p.id = f.perfume_id
               GROUP BY n.id ORDER BY lower(n.name)"""
        ).fetchall()


def fetch_perfumers():
    with connect() as conn:
        rows = conn.execute(
            """SELECT m.name AS perfumer, p.scento_id, p.name, b.name AS brand,
                      p.concentration, p.family
               FROM perfumers m
               JOIN perfume_perfumers pp ON pp.perfumer_id = m.id
               JOIN public_perfumes p ON p.id = pp.perfume_id
               JOIN brands b ON b.id = p.brand_id
               ORDER BY lower(m.name), p.name""").fetchall()
    people = {}
    for row in rows:
        people.setdefault(row.pop("perfumer"), []).append(row)
    return [{"name": name, "perfumes": works} for name, works in people.items()]


def fetch_facets():
    """The choices offered by the browse page's filters."""
    with connect() as conn:
        def column(sql):
            return [r["value"] for r in conn.execute(sql).fetchall()]

        return {
            "total": conn.execute(
                "SELECT count(*) AS n FROM public_perfumes").fetchone()["n"],
            "brands": column(
                """SELECT DISTINCT b.name AS value FROM public_perfumes p
                   JOIN brands b ON b.id = p.brand_id ORDER BY 1"""),
            "concentrations": column(
                """SELECT DISTINCT concentration AS value FROM public_perfumes
                   WHERE concentration IS NOT NULL ORDER BY 1"""),
            "genders": column(
                """SELECT DISTINCT x.gender AS value FROM extra_details x
                   JOIN public_perfumes p ON p.id = x.perfume_id
                   WHERE x.gender IS NOT NULL ORDER BY 1"""),
            "accords": column(
                """SELECT DISTINCT a.accord AS value FROM perfume_accords a
                   JOIN public_perfumes p ON p.id = a.perfume_id ORDER BY 1"""),
            "families": column(
                """SELECT DISTINCT family AS value FROM public_perfumes
                   WHERE family IS NOT NULL ORDER BY 1"""),
            "notes": column(
                """SELECT DISTINCT n.name AS value FROM notes n
                   JOIN formulation_notes fn ON fn.note_id = n.id
                   JOIN formulations f ON f.id = fn.formulation_id
                   JOIN public_perfumes p ON p.id = f.perfume_id ORDER BY 1"""),
        }
