# Perfume database (MVP backend)

A local backend to search, filter and compare 1,142 perfumes, and to find similar ones.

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
```

Run the `.sql` files once each, in this order. `add_publication.sql` shows `UPDATE 0`
on a new database, which is expected: `load.py` publishes the records it adds.

## Daily use

Each new terminal needs `$env:PGPASSWORD` set again.

```powershell
python -m uvicorn main:app --reload    # start the server (Ctrl+C stops it)
python -m unittest -v                  # run the tests
```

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
