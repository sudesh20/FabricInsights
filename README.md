# Fabric Insights

Fabric Insights is a web application for exploring manufacturing data from the CSE 412 Phase 2 database. It brings production lines, machines, events, utilization records, and jobs into one place for quick review and analysis.

## Getting Started

### Requirements

- Node.js 20 or later
- pnpm

### Install and run

```sh
pnpm install
pnpm dev
```

Open the local address printed in the terminal. On the first launch, the app initializes its PostgreSQL database in the browser and loads the schema and sample data from `public/data/`. Later visits to the same browser profile reuse that local database.

### Build and run the production version

```sh
pnpm build
pnpm start
```

## What You Can Do

- Review production line utilization, machine status, and database record counts.
- Run seven predefined analyses based on the project requirements.
- Find an analysis using the question-style search.
- View results as charts and tables, then export them as CSV.
- Browse the database catalog and see each table’s description and row count.

## Database

The application uses PGlite, a WebAssembly version of PostgreSQL that runs in the browser. It stores the database locally through IndexedDB, so a hosted database and database credentials are not required.

The browser app loads its schema and sample data from `webapp/public/data/`. The matching Phase 2 SQL files are in `Project/sql/`. Together, the six tables contain 11,146 synthetic manufacturing records.

## Question Routing

Questions are matched to one of the supported analyses. The app does not generate SQL from questions, and the analyses do not modify database records.

An optional Gemini API integration can help route questions when `GEMINI_API_KEY` is configured on the server. The built-in routing works without an API key.

## Project Structure

```text
Project/sql/              Phase 2 schema, data, queries, and database setup
webapp/                   Fabric Insights application
webapp/public/data/        Browser database files and initialization SQL
```
