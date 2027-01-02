# EDC (Eau de Contraste)

A free, non-commercial perfume comparison site: browse, search and compare 24,423 perfumes side by side.

**Live site:** https://segan-ix.github.io/Fragrance-Comp-Site/

## Features

- Search by name, brand or note, tolerating spelling mistakes
- Browse by brand, note, perfumer or family, with filters
- Compare up to four perfumes and find similar ones
- Ask EDC, a chat assistant that answers from the catalogue
- Light (default), dark and system themes

## How it works

The published site is static. PostgreSQL and FastAPI are used locally to manage the data and build `docs/`. In production, `pages/engine.js` searches and compares in the browser. The assistant calls Google Gemini through a Cloudflare Worker, which holds the API key.

Records from Scento also show live detail from the Scento Perfume API, which is never stored.

## Setup

Requires Python 3.13 and PostgreSQL. Run in PowerShell from the project folder:

```powershell
python -m pip install -r requirements.txt

$psql = (Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe")[-1].FullName
$env:PGPASSWORD = (Get-Credential postgres).GetNetworkCredential().Password

& $psql -U postgres -c "CREATE DATABASE perfume;"
& $psql -U postgres -d perfume -f schema.sql
& $psql -U postgres -d perfume -f add_note_parents.sql
& $psql -U postgres -d perfume -f add_search.sql
& $psql -U postgres -d perfume -f add_publication.sql
& $psql -U postgres -d perfume -f add_audit.sql
& $psql -U postgres -d perfume -f add_fragrantica.sql

python load.py          # asks for the password
& $psql -U postgres -d perfume -f add_details.sql
& $psql -U postgres -d perfume -f add_perfumers.sql
```

Run each `.sql` file once, in this order. `UPDATE 0` from `add_publication.sql` is expected on a new database.

### Fragrantica data

Download the [dataset](https://www.kaggle.com/datasets/olgagmiufana1/fragrantica-com-fragrance-dataset), keep it outside the project folder, then:

```powershell
python load_fragrantica.py "$HOME\Downloads\Kaggle_Fragrantica.zip"
python load_fragrantica.py --remove    # back to Scento only
```

## Usage

Set `$env:PGPASSWORD` in each new terminal.

```powershell
python -m uvicorn main:app --reload    # http://127.0.0.1:8000
python -m unittest -v                  # tests
```

Interactive API reference: `http://127.0.0.1:8000/docs`.

| Route | Does |
|---|---|
| `/search?q=aventsu` | Search names, brands and notes |
| `/filter?brand=creed&notes=bergamot,musk&match=any` | Filtered list |
| `/compare?perfumes=creed-aventus,ysl-libre` | Compare 2 to 4 perfumes |
| `/similar/creed-aventus` | Closest matches |
| `/perfume/creed-aventus` | One record |

Change a record's status (every change needs a reason and is logged):

```powershell
python admin.py show creed-aventus
python admin.py dispute creed-aventus "Reason"
```

Actions: `show`, `verify`, `partial`, `dispute`, `unverify`, `archive`, `publish`. Use `verify` only after checking every field.

## Deployment

**Site:** after changing the data, `static/` or `pages/`, run `python build_pages.py`, commit and push. GitHub Pages serves `docs/` from `main`. Do not edit the generated files in `docs/`.

**Assistant:** see [setup and deployment](docs/documentation/setup.md).

**Python host (optional):** install with `pip install -r requirements.txt`, set `DATABASE_URL`, and start with `uvicorn main:app --host 0.0.0.0 --port $PORT`.

Never commit passwords, API keys or connection strings.

## Project structure

| Path | Holds |
|---|---|
| `static/` | Site source (HTML, CSS, JavaScript) |
| `pages/` | In-browser engine and chat panel |
| `docs/` | Published site; `docs/documentation/` is hand-written |
| `worker/` | Cloudflare Worker |
| `main.py` | Web routes |
| `database.py` | Connection and queries |
| `comparison.py`, `similarity.py` | Note comparison and scoring |
| `load.py`, `launch_set.csv` | Scento import |
| `load_fragrantica.py` | Fragrantica import |
| `scento_api.py` | Live Scento lookups |
| `build_pages.py`, `admin.py` | Build and record status |
| `*.sql` | Database schema and additions |

## Similarity score

An estimate from recorded data, not a measure of smell.

| Notes | Accords | Family | Concentration | Release year |
|---|---|---|---|---|
| 35 | 30 | 20 | 10 | 5 |

Unknown parts are left out and the other weights rescaled. No score is given without notes. `similarity.py` and `pages/engine.js` must be changed together.

Only published records that are not disputed are shown.

## Known limits

- Records are not independently verified.
- Many perfumes lack a perfumer, family or concentration.
- No bottle sizes or availability data.
- The two sources name some notes differently, which lowers some scores.
- Only one pair of related notes (Jasmine, Jasmine Sambac).
- Source is recorded per record, not per field.
- Similarity weights are untested against expert judgement.
- Repeat imports skip existing records instead of detecting changes.

## Data and credit

- [Scento Perfume Database](https://www.scento.com/perfume-database), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Filtered to perfumes with a concentration and top, middle and base notes.
- [Fragrantica.com Fragrance Dataset](https://www.kaggle.com/datasets/olgagmiufana1/fragrantica-com-fragrance-dataset) by olgagmiufana1, licensed [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). Adapted: cleaned, names reformatted, duplicates merged, ratings and review text left out.

**The combined data, including `docs/data.json`, is shared under CC BY-NC-SA 4.0 for non-commercial use.** EDC is not affiliated with Fragrantica or Scento.

## Licences

- **Code:** MIT, see [LICENSE](LICENSE).
- **Data:** see [DATA-LICENSE.md](DATA-LICENSE.md).
