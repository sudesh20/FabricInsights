# Manufacturing Equipment Analysis — Midterm (PostgreSQL)

## Setup

Requires PostgreSQL (tested on 16). From the repo root:

```sh
createdb cse412_mfg
psql -q -d cse412_mfg -f Project/sql/setup.sql      # build schema + load data (also resets)
```

## Files

| File | Rubric part |
|---|---|
| `sql/01_schema.sql` | 1. ER-to-relational DDL (6 tables, PKs, FKs, CHECKs) |
| `sql/02_data.sql` | 2. Data as SQL `INSERT` statements (generated — don't hand-edit) |
| `sql/03_queries.sql` | 3. SELECT queries for the 7 proposal requests |
| `sql/04_dml_demo.sql` | 3. INSERT / UPDATE / DELETE demo with before/after output |
| `sql/setup.sql` | Runs 01 + 02 and prints row counts |
| `scripts/generate_data.py` | Regenerates `02_data.sql` (`python3 Project/scripts/generate_data.py`) |

## Data

Synthetic, deterministic (seed 412) data for the 30 days ending
**2026-10-24 00:00**; the queries treat that moment as "now".

- 4 production lines × 6 machine types (Deposition → Lithography → Etch → Ion Implant → CMP → Metrology) = 24 machines
- ~5.8k machine events, 4,320 utilization records (4-hour windows), 160 wafer-lot jobs, ~800 job/machine steps
- Built-in patterns: lithography is the bottleneck (~87% utilization), Machine 12 (METRO-B1) is unreliable, Line D (pilot) is underused

## Demo script (PostgreSQL console)

```sql
\i Project/sql/setup.sql           -- import (or do this before the demo)
SELECT * FROM production_line;      -- show each table
SELECT * FROM machine;
SELECT * FROM machine_event LIMIT 20;
SELECT * FROM utilization_record LIMIT 20;
SELECT * FROM production_job LIMIT 20;
SELECT * FROM job_machine LIMIT 20;
\i Project/sql/03_queries.sql       -- selection queries
\i Project/sql/04_dml_demo.sql      -- insert / update / delete
\i Project/sql/setup.sql            -- reset afterwards
```

## Final application

The React application is in `../webapp/`. It runs PGlite, a WebAssembly build of PostgreSQL, in the browser and imports the same Phase 2 schema and sample SQL. It provides a production dashboard, seven fixed read-only analyses, charts, tables, CSV export, and a schema catalog. See `../webapp/README.md` for launch instructions. `sql/database_dump.sql` is a combined schema-and-data SQL export for loading the deterministic synthetic dataset into a standard PostgreSQL installation.

The web app does not require a hosted PostgreSQL server or `DATABASE_URL`. Optional Gemini question routing can be enabled with a private `GEMINI_API_KEY`; built-in question routing and direct analysis selection work without an API key. The Phase 1 proposal names course Intel simulation data, while this Phase 2 repository contains synthetic data; the app uses the repository dataset.
