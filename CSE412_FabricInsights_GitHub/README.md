# CSE 412 Manufacturing Equipment Analysis

Phase 3 web application and reproducible PostgreSQL project files.

## Project

The project models four manufacturing production lines, 24 machines, machine events, utilization, production jobs, and job-machine processing steps. The synthetic dataset is deterministic and covers the 30 days ending October 24, 2026. The web application presents a production dashboard, seven proposal-aligned read-only analyses, result charts and tables, CSV export, and a data catalog.

## Run the web application

The app uses PGlite, PostgreSQL compiled to WebAssembly, in the browser. On first launch it imports the project's Phase 2 schema and data SQL into local browser storage. No hosted PostgreSQL credentials or API key are required for the analyses.

Install Node.js 20 or later and pnpm. From this folder:

```sh
cd webapp
pnpm install
pnpm dev
```

Open the local address shown in the terminal. First launch takes longer while the browser initializes PostgreSQL and loads the sample data. The database persists in that browser profile.

For a production build:

```sh
cd webapp
pnpm install
pnpm build
pnpm start
```

Optional Gemini-based question routing requires `GEMINI_API_KEY` in a local `.env` file. The built-in question router and seven fixed analyses work without the key. Never commit credentials.

## Use PostgreSQL directly

The repository also supports a standard PostgreSQL installation. From this folder:

```sh
createdb cse412_mfg
psql -v ON_ERROR_STOP=1 -d cse412_mfg -f Project/sql/setup.sql
```

To load the combined dump into a new database, use `Project/sql/database_dump.sql`. The GitHub repository supplies SQL source and data; it does not include a hosted database server or connection credentials.

## Project files

- `Project/sql/01_schema.sql`: six-table schema with keys and constraints.
- `Project/sql/02_data.sql`: deterministic synthetic records.
- `Project/sql/03_queries.sql`: seven project analyses.
- `Project/sql/04_dml_demo.sql`: insert, update, delete, and constraint demonstrations.
- `Project/sql/setup.sql`: schema and data setup with row counts.
- `Project/sql/database_dump.sql`: combined schema and data export.
- `Project/scripts/generate_data.py`: regenerates the sample data.
- `webapp/`: React application and embedded PostgreSQL database engine.

See `Project/README.md` for the original SQL workflow and `webapp/README.md` for application details.
