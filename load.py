import csv
import sys
from getpass import getpass

import psycopg


def get_or_create(cur, table, name):
    """Return the id of a brand or note, adding it first if it is new."""
    cur.execute(
        f"INSERT INTO {table} (name) VALUES (%s) ON CONFLICT (name) DO NOTHING",
        (name,),
    )
    cur.execute(f"SELECT id FROM {table} WHERE name = %s", (name,))
    return cur.fetchone()[0]


def load_perfume(cur, row):
    brand_id = get_or_create(cur, "brands", row["Brand"])

    cur.execute(
        """INSERT INTO perfumes
               (brand_id, scento_id, name, concentration, family, release_year,
                source_url, source_id, collected_on, publication_status)
           VALUES (%s, %s, %s, %s, %s, %s, %s,
                   (SELECT id FROM sources WHERE name = 'Scento'),
                   CURRENT_DATE, 'published')
           ON CONFLICT (scento_id) DO NOTHING
           RETURNING id""",
        (brand_id, row["Scento ID"], row["Perfume"], row["Concentration"],
         row["Family"], int(row["Release year"]) if row["Release year"] else None,
         row.get("Source URL")),
    )
    result = cur.fetchone()
    if result is None:
        return False  # already loaded

    cur.execute(
        "INSERT INTO formulations (perfume_id) VALUES (%s) RETURNING id",
        (result[0],),
    )
    formulation_id = cur.fetchone()[0]

    for column, position in [("Top notes", "top"), ("Middle notes", "middle"),
                             ("Base notes", "base")]:
        for note in row[column].split("; "):
            cur.execute(
                """INSERT INTO formulation_notes (formulation_id, note_id, position)
                   VALUES (%s, %s, %s) ON CONFLICT DO NOTHING""",
                (formulation_id, get_or_create(cur, "notes", note), position),
            )
    return True


def main():
    filename = sys.argv[1] if len(sys.argv) > 1 else "launch_set.csv"
    password = getpass("PostgreSQL password: ")
    added = 0
    with psycopg.connect(dbname="perfume", user="postgres",
                         host="localhost", password=password) as conn:
        with conn.cursor() as cur, open(filename, encoding="utf-8") as f:
            for row in csv.DictReader(f):
                added += load_perfume(cur, row)
    print(f"Added {added} perfumes")


if __name__ == "__main__":
    main()
