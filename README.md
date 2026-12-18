# Company Watch

A local research inbox for job seekers. Track public RSS and Atom feeds, compare revisions and connect a company's work to your own project examples.

Use [Developer Outreach Skills](https://github.com/ElaiElaiElai1113/developer-outreach-skills) to turn a saved brief into a verified research note. Company Watch also works on its own.

![Fictional Northline release with its previous version and a matching work sample](docs/demo.png)

## Try the one-minute demo

Use Node.js 24 LTS and npm from the repository root.

```sh
npm ci
npm run build
npm run demo
```

Open the loopback URL printed by Vite. Choose **Run check**, then open Northline. Compare the old reservation flow with the group booking update. Check the sample regression test. Save it, simulate a timeout and retry. Saved still contains one revision. Refresh to reset.

The static demo uses bundled fictional data. Only the built `dist/` directory is intended for a static host. It works at a subpath. The demo simulates checks in memory. Real parsing, transactions and retries run in local mode.

## Use your own feeds

1. Create a directory outside the repository. Copy [config.example.json](config.example.json) there as `config.json`.
2. Edit the HTTPS feed URLs and company names. Use trusted public feeds that permit polling. Replace the sample projects with your own work, exact phrases, verified contributions and optional public HTTPS links.
3. Set `WATCH_HOME` to that directory. Restart after editing. Without an override, the app uses ignored `.watch/` and falls back to the example config.
4. Run `npm start` after building. Open [the local inbox](http://127.0.0.1:4317/). Choose **Run check**. Stop with Ctrl+C.

```powershell
$env:WATCH_HOME = (Resolve-Path ../my-watch).Path
npm start
```

```sh
WATCH_HOME=../my-watch npm start
```

For a single check without a browser, stop the app and run `npm run check` with the same environment. It exits nonzero on partial failure. One process owns the database. Allow a stale lock to expire after an abrupt exit. No background schedule is created.

## Architecture

```mermaid
flowchart LR
  A[Trusted feeds] --> B[TypeScript worker]
  B --> C[Embedded PostgreSQL via PGlite]
  C --> D[Loopback HTTP API]
  D --> E[React research inbox]
  E --> F[Saved JSON brief]
  G[Fictional fixtures] --> H[Static demo]
```

The worker reads up to the first 15 usable entries per feed. A source plus GUID, Atom ID or link identifies the item. Changes to its title, summary excerpt or URL create a revision. A transaction compares the latest record and a unique hash includes the previous revision to support reversions. Repeated scans leave review decisions intact. One in-flight scan is shared. Transient failures get up to three attempts. An empty or malformed feed leaves earlier evidence in place. A new URL starts a new source history.

Matching uses normalized whole terms including phrases. A hit is a reason to inspect the original. Hiring, location eligibility and pay remain unknown. On **Saved**, export an individual brief to use with Developer Outreach Skills. Never publish your private configuration, database, exports or contact history.

## Local API

| Method | Route | Response |
| --- | --- | --- |
| GET | `/api/state` | Active sources and last success, revisions, reviews and configured work examples |
| GET | `/api/saved` | Array of saved company-watch/1 briefs with matches |
| POST | `/api/check` | Updated state after reading feeds |
| POST | `/api/review/{id}/{inbox,saved,dismissed}` | Updated state or 404 for an unknown revision |

Writes require the header `X-Watch-Action: 1`. Example of an empty workspace before checking a feed, with project examples omitted for brevity:

```json
{"changes":[],"health":[{"company":"Example","url":"https://example.org/feed","last":null,"attempts":0,"error":null}],"projects":[]}
```

## Tests

```sh
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

Tests cover RSS, Atom, malformed input, retries, concurrent duplicates, saved states across reopens, changed entries and reversions. Playwright exercises keyboard, mobile, desktop, export and timeout recovery with fictional data. CI uses Linux and Node 24.

## Boundaries

Single-user local software. Keep the server on loopback, never expose it through a tunnel or host it publicly. Other processes on the same computer may read the API. Only configure feeds you trust, without secrets or internal URLs. No redirects, authentication or arbitrary website crawling. UTF-8 XML only, up to 5 MB, with a 12-second timeout per request. Summaries are truncated at 900 characters. Old changes remain in the local database. Removing a feed hides its records. Back up the private directory while the server is stopped. A first observation may predate the scan by months. Verify all external evidence before acting.

## License

Company Watch is available under the [MIT License](LICENSE). Third-party dependencies retain their own licenses. See [bundled notices](public/) for the fonts, icons and React.
