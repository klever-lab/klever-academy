# Development

Use Node.js 22.18 or later and npm. Run the commands from the repository root. [Package scripts](../package.json)

```sh
npm ci
npm run dev
```

Open [the local Vite server](http://127.0.0.1:5173/). `npm run dev` starts the Node + SQLite server on `127.0.0.1:5174` and Vite on `127.0.0.1:5173`; Vite proxies `/api` and `/healthz` to the Node server. Both ports are strict. Set `ACADEMY_PORT` for the Node server and `ACADEMY_WEB_PORT` for Vite. The app fetches `/api/library` on every page load, so reloading reflects the current SQLite state. [Vite configuration](../vite.config.ts) · [Development runner](../scripts/dev.mjs)

The server opens `${ACADEMY_DATA}/academy.sqlite`, defaulting to `.local/academy.sqlite`. The data directory is gitignored and created on demand. Set `ACADEMY_DATA` to use another directory, `ACADEMY_DB` to override the database file, and `ACADEMY_LIBRARY` to validate and seed another catalog file. Startup validates `data/library.json`, creates the schema, and replaces the derived SQLite contents in one transaction. [Database module](../server/db.ts)

| Command | Purpose |
| --- | --- |
| `npm ci` | Install dependencies from the committed lockfile. |
| `npm run dev` | Run the Node server and live-reloading Vite server together. |
| `npm run validate:data` | Check the [published data contract](learning-data.md) without building. Use `npm run validate:data -- path/to/library.json` to check another file. |
| `npm run build` | Validate the library, check TypeScript, and write the production assets to `dist/`. |
| `npm start` | Serve `dist/` and `/api/library` from the Node + SQLite server on port 5174. |
| `npm run db:sync` | Validate the catalog and replace the local SQLite database contents explicitly. Pass a catalog path and database path if needed. |
| `npm run test:server` | Run the Node test suite for SQLite, HTTP, and static routing. |
| `npm test` | Build and run the Playwright suite against the Node + SQLite server. |

## Tests

`npm test` builds first, then Playwright starts the production Node server on `127.0.0.1:5175` with `.local/playwright/academy.sqlite`. Use `ACADEMY_TEST_PORT` to override the port, `ACADEMY_TEST_DATA` to move that database, and `CHROMIUM_PATH` to select a Chromium executable. Failed browser tests save screenshots in `test-results/`. [Playwright configuration](../playwright.config.ts)

- The library suite checks the committed catalog, validation, the public browsing experience, HTTP endpoints, and live SQLite reloads. It starts an isolated server and database for the reload test. [Library tests](../tests/library.spec.ts)
- The table suite checks shared table behavior using representative resources and practice. [Table tests](../tests/table.spec.ts)
- The server suite checks schema creation, foreign keys, idempotent seeding, invalid-data failure, `/healthz`, `/api/library`, static and SPA routing, and path-traversal rejection. [Server tests](../server/server.test.ts)

Browser fixtures replace the `/api/library` response for focused UI tests. The main integration test and the SQLite reload test do not intercept the API. Validation tests write invalid examples to temporary files and invoke the command-line validator there, so the committed catalog remains untouched.
