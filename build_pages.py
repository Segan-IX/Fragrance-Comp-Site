"""Build the copy of the site that GitHub Pages hosts, in the docs/ folder.

GitHub Pages serves files only, so this saves the public perfumes to docs/data.json
and lets pages/engine.js do the server's work in the browser. Run it again whenever
the data or the files in static/ change, then commit docs/.
"""
import json
import shutil
from pathlib import Path

from database import (fetch, fetch_brands, fetch_facets, fetch_note_parents,
                      fetch_notes, fetch_perfumers)

HERE = Path(__file__).parent
DOCS = HERE / "docs"


def compact(perfumes, notes):
    """Say each repeated thing once, to keep the download small."""
    note_at = {n["name"]: i for i, n in enumerate(notes)}
    repeated, seen, rows = [], {}, []
    for p in perfumes:
        common = (p["label"], p["attribution"], p["extra_from"])
        if common not in seen:
            seen[common] = len(repeated)
            repeated.append(common)
        row = {k: v for k, v in p.items()
               if v not in (None, []) and k not in ("label", "attribution", "extra_from")}
        row["notes"] = [[note_at[n] for n in p["notes"][level]]
                        for level in ("top", "middle", "base")]
        row["from"] = seen[common]
        rows.append(row)
    return {"perfumes": rows, "sources": repeated}


def build():
    DOCS.mkdir(exist_ok=True)
    perfumes = sorted(fetch(None), key=lambda p: (
        p["brand"].lower(), p["name"].lower(), p["concentration"] or ""))
    notes = fetch_notes()
    data = {"licence": "See DATA-LICENSE.md in the repository: "
                       "https://github.com/Segan-IX/Fragrance-Comp-Site",
            **compact(perfumes, notes), "facets": fetch_facets(),
            "brands": fetch_brands(), "notes": notes,
            "parents": fetch_note_parents()}
    (DOCS / "data.json").write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    for name in ("style.css", "favicon.svg"):
        shutil.copy(HERE / "static" / name, DOCS / name)
    for name in ("engine.js", "chat-widget.js"):
        shutil.copy(HERE / "pages" / name, DOCS / name)

    # app.js without its server request; engine.js supplies api() instead
    app = (HERE / "static" / "app.js").read_text(encoding="utf-8")
    start = app.index("async function api(path) {")
    end = app.index("function say(message)")
    (DOCS / "app.js").write_text(app[:start] + app[end:], encoding="utf-8")

    page = (HERE / "static" / "index.html").read_text(encoding="utf-8")
    page = page.replace('<script src="app.js"></script>',
                        '<script src="engine.js"></script>\n  <script src="app.js"></script>\n'
                        '  <script src="chat-widget.js"></script>')
    (DOCS / "index.html").write_text(page, encoding="utf-8")
    (DOCS / ".nojekyll").write_text("")   # serve the files as they are
    print(f"Built docs/ with {len(perfumes)} perfumes")


if __name__ == "__main__":
    build()
