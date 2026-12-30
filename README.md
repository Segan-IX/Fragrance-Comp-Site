# EDC (Eau de Contraste)

A perfume comparison site: browse, search and compare 1,142 perfumes side by side.

## Data and credit

Scento Perfume Database, https://www.scento.com/perfume-database, licensed CC BY 4.0
(https://creativecommons.org/licenses/by/4.0/). This project uses a filtered subset:
only perfumes with a concentration and top, middle and base notes. Records are not
independently verified.

## Requirements

- Python 3
- PostgreSQL, with the password for the `postgres` user

## Setup from nothing (PowerShell)

Run these in the project folder.

```powershell
python -m pip install -r requirements.txt

$psql = (Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe")[-1].FullName
$env:PGPASSWORD = "your-password"   # never save the real one in a file

& $psql -U postgres -c "CREATE DATABASE perfume;"
& $psql -U postgres -d perfume -f schema.sql
& $psql -U postgres -d perfume -f add_note_parents.sql
& $psql -U postgres -d perfume -f add_search.sql
& $psql -U postgres -d perfume -f add_publication.sql
& $psql -U postgres -d perfume -f add_audit.sql

python load.py          # asks for the password
& $psql -U postgres -d perfume -f add_details.sql   # brand and note descriptions
& $psql -U postgres -d perfume -f add_perfumers.sql  # perfumers
```

Run the `.sql` files once each, in this order. `add_publication.sql` shows `UPDATE 0`
on a new database, which is expected: `load.py` publishes the records it adds.

## Daily use

Each new terminal needs `$env:PGPASSWORD` set again.

```powershell
python -m uvicorn main:app --reload    # start the server (Ctrl+C stops it)
python -m unittest -v                  # run the tests
```

## GitHub Pages

`python build_pages.py` writes a copy of the site to `docs/` that needs no server:
`pages/engine.js` does the search, filtering and comparison in the browser. Commit
`docs/`, then in the repository's Settings, under Pages, deploy from `main` and `/docs`.

## Hosting with Python

The site runs on any Python host with a PostgreSQL database.

- Build: `pip install -r requirements.txt`
- Start: `uvicorn main:app --host 0.0.0.0 --port $PORT`
- Set `DATABASE_URL` to the database's connection string (keep it out of the code).

## Public pages

Open `http://127.0.0.1:8000` with the server running. The pages are in `static/`
(`index.html`, `style.css`, `app.js`). Fonts load from Google Fonts.

Themes: dark by default, with light and System options. Colours are the variables at the
top of `style.css`.

Images: there are none yet. A perfume, brand or note shows a photo when the data the
server sends includes `image_url`. That needs a database field, the queries in
`database.py` and `main.py` updated to return it, and a licence recorded per photo.

## Live detail from Scento

A perfume page asks the Scento Perfume API for extra detail (`scento_api.py`,
`/live/{id}`). Answers are kept in memory for an hour and never written to the database,
in line with https://www.scento.com/terms-of-service#perfume-api. If Scento is
unreachable or the answer is for a different perfume, the section is left out.

## Addresses

Base: `http://127.0.0.1:8000`. Interactive documentation: `/docs`.

| Address | Does |
|---|---|
| `/search?q=aventsu` | Search names, brands and notes; tolerates spelling mistakes |
| `/filter?brand=creed&notes=bergamot,musk&match=any` | Filter by brand, concentration, family, notes |
| `/compare?perfumes=creed-aventus,ysl-libre` | Compare 2 to 4 perfumes |
| `/similar/creed-aventus` | Closest matches to one perfume |

## Admin

```powershell
python admin.py show creed-aventus
python admin.py dispute creed-aventus "Why"
```

Actions: `show`, `verify`, `partial`, `dispute`, `unverify`, `archive`, `publish`.
Every change needs a reason and is kept in `audit_logs`. Use `verify` only after
checking every field.

## Files

| File | Holds |
|---|---|
| `main.py` | Web addresses |
| `database.py` | Connection and queries |
| `comparison.py` | Shared, unique and related notes |
| `similarity.py` | Scoring and weights |
| `admin.py` | Status changes |
| `load.py`, `launch_set.csv` | Data import |
| `test_logic.py` | Tests |
| `static/` | Public pages |

## Rules

- The public sees only published records that are not disputed (the `public_perfumes` view).
- Similarity is an algorithmic estimate. Missing dimensions are left out and the other
  weights are rescaled. No score is given without notes.

## Known limits

- No accords, gender, bottle sizes or availability data yet.
- Few release years and perfumers.
- Only one pair of related notes (Jasmine, Jasmine Sambac).
- Source is recorded per record, not per field.
- Similarity weights are untested against expert judgement.
- Repeat imports skip existing records instead of detecting changes.
