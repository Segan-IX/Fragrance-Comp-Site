"""Change a record's status.

  python admin.py show creed-aventus
  python admin.py dispute creed-aventus "Release year conflicts with brand site"
  python admin.py verify creed-aventus "Every field checked against <page address>"
"""
import argparse

from database import connect

# command: (column to change, new value)
ACTIONS = {
    "verify": ("verification_status", "verified"),
    "partial": ("verification_status", "partially_verified"),
    "dispute": ("verification_status", "disputed"),
    "unverify": ("verification_status", "unverified"),
    "archive": ("publication_status", "archived"),
    "publish": ("publication_status", "published"),
}


def find(conn, scento_id):
    perfume = conn.execute(
        """SELECT p.id, b.name AS brand, p.name, p.concentration,
                  p.publication_status, p.verification_status
           FROM perfumes p JOIN brands b ON b.id = p.brand_id
           WHERE p.scento_id = %s
           FOR UPDATE OF p""",
        (scento_id,),
    ).fetchone()
    if perfume is None:
        raise SystemExit(f"Not found: {scento_id}")
    return perfume


def show(conn, scento_id):
    p = find(conn, scento_id)
    print(f"{p['brand']} {p['name']} ({p['concentration']})")
    print(f"  publication:  {p['publication_status']}")
    print(f"  verification: {p['verification_status']}")
    history = conn.execute(
        "SELECT * FROM audit_logs WHERE perfume_id = %s ORDER BY id", (p["id"],)
    ).fetchall()
    for h in history:
        print(f"  {h['changed_at']:%Y-%m-%d %H:%M}  {h['old_value']} -> "
              f"{h['new_value']}: {h['reason']}")


def change(conn, action, scento_id, reason):
    column, new = ACTIONS[action]  # fixed names, never typed by the user
    p = find(conn, scento_id)
    old = p[column]
    if old == new:
        print(f"Already {new}. Nothing changed.")
        return
    conn.execute(f"UPDATE perfumes SET {column} = %s WHERE id = %s",
                 (new, p["id"]))
    conn.execute(
        """INSERT INTO audit_logs
               (perfume_id, field, old_value, new_value, reason)
           VALUES (%s, %s, %s, %s, %s)""",
        (p["id"], column, old, new, reason),
    )
    print(f"{p['brand']} {p['name']}: {old} -> {new}")


def main():
    parser = argparse.ArgumentParser(description="Change a record's status")
    parser.add_argument("action", choices=["show", *ACTIONS])
    parser.add_argument("perfume", help="the Scento ID, e.g. creed-aventus")
    parser.add_argument("reason", nargs="?", default="",
                        help="required for every change")
    args = parser.parse_args()
    if args.action != "show" and not args.reason.strip():
        parser.error("give a reason in quotes")

    with connect() as conn:  # the change and its history save together
        if args.action == "show":
            show(conn, args.perfume)
        else:
            change(conn, args.action, args.perfume, args.reason.strip())


if __name__ == "__main__":
    main()
