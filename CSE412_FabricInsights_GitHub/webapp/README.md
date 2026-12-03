# Fabric Insights

A manufacturing analytics web application for the CSE 412 Phase 2 PostgreSQL project.

## Start

Requirements: Node.js 20 or later and pnpm.

```sh
pnpm install
pnpm dev
```

Open the local URL printed by the development server. The first browser launch initializes PostgreSQL and imports the schema and sample data from `public/data/`. Later launches reuse the database stored in that browser profile.

Build and run the production app:

```sh
pnpm build
pnpm start
```

## Database

The app runs PGlite, a WebAssembly build of PostgreSQL, in the browser and stores its database locally with IndexedDB. The database is initialized from the same Phase 2 schema and synthetic data SQL as `Project/sql/`. It includes six tables and 11,146 rows. No hosted server or database credentials are included in the GitHub project.

## Features

- Production overview with line utilization, machine status, and project data counts.
- Seven fixed, read-only analyses aligned with the project proposal.
- Search-style question routing to a supported analysis.
- Charts, readable result tables, and CSV export.
- Data catalog with table descriptions and row counts.
- Optional Gemini intent routing through a server-side `GEMINI_API_KEY`; built-in routing works without it.

Questions select from the approved query list. They do not generate SQL or modify database records.
