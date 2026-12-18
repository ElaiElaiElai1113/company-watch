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

The static demo uses bundled fictional data. Only the built `dist/` (never `local-dist/`) directory is intended for a static host. It works at a subpath. The demo simulates checks in memory. Real parsing, transactions and retries run in local mode.

## Start an employer list

Run `npm start` after building. Open the printed local address and use **Add company** to save a public HTTPS reference. Select a result to record the next check, dismiss it or restore it. Group matching listings only after verifying they refer to the same employer. **Feed inbox** opens the existing revision history.

An empty home starts without feeds. To preview a local UTF-8 JSON report (under 10 MB, up to 2,000 entries), use **Import report**, review any partial coverage and select individual Jobicy references. No pages are fetched during import. Previously recorded URLs stay saved with their notes. A report uses this structure (illustrative data only).

```json
{"checked":"2026-01-01","failures":{},"results":[{"portal":"jobicy","company":"Example","title":"Designer","url":"https://jobicy.com/jobs/123-example"}]}
```

Add an optional `paused` array of lowercase provider names or domains to config.json to skip them at import. Keep the app private. Shut it down before backing up the entire home. To roll back, stop the app, preserve the newer home separately and restore a complete backup with its corresponding version. A missing configuration in an existing home stops startup to avoid losing state.

## Use your own feeds

1. Create a directory outside the repository. Copy [config.example.json](config.example.json) there as `config.json`.
2. Edit the HTTPS feed URLs and company names. Use trusted public feeds that permit polling. Replace the sample projects with your own work, exact phrases, verified contributions and optional public HTTPS links.
3. Set `WATCH_HOME` to that directory. Restart after editing. Without an override, the app uses ignored `.watch/` and initializes an empty configuration on first use.
4. Run `npm start` after building. Open [the local inbox](http://127.0.0.1:4317/). Choose **Run check**. Stop with Ctrl+C.

```powershell
$env:WATCH_HOME = (Resolve-Path ../my-watch).Path
npm start
```

```sh
WATCH_HOME=../my-watch npm start
```

For a single check without a browser, stop the app and run `npm run check` with the same environment. It exits nonzero on partial failure. One process owns the database. Allow a stale lock to expire after an abrupt exit. No background schedule is created.

## Bring one example to a job inquiry

In each private project, use `proof` for what you personally changed. Add an optional `verification` for how you checked it. A match shows **How I checked it** when supplied. Both the browser export and local saved API carry this field on matching projects in `company-watch/1`. Older configurations still work.

```json
{
  "name": "Fictional court scheduler",
  "proof": "Added a regression test for group reservations.",
  "verification": "I checked that an owner and a guest with the same ID count as two participants.",
  "terms": ["group bookings", "participants"]
}
```

Save the relevant update and compare the original article with the example. A group booking announcement could suggest a useful test. It gives no evidence that the company has a bug. Verify the role and the contact route separately. Keep client details out of project notes and exports. The optional [private evidence queue](https://github.com/ElaiElaiElai1113/developer-outreach-skills#optional-company-watch-integration) can carry these notes into draft review.

### Turn a match into a natural introduction

Use the saved brief to remember what happened. Pick the detail that helps explain why you reached out. You can leave the rest in your notes.

For example, imagine Northline invites introductions from testers and has just added group bookings. A developer who worked on the fictional scheduler above might write the following.

> I’m looking for remote QA work and saw your update about group bookings. I worked on something similar for a court booking app.
>
> In our app, a guest could have the same ID as the person who booked the court. I wrote a test to make sure both people still counted toward the group size.

The opening explains the job search. The second paragraph gives the reader a reason to consider the applicant. If a feed match feels forced, skip it. A verified staffing specialty or a role the team advertises may explain the connection better. Use the [cold email skill](https://github.com/ElaiElaiElai1113/developer-outreach-skills/tree/main/skills/cold-email) for the full inquiry and [review the wording and evidence](https://github.com/ElaiElaiElai1113/developer-outreach-skills/tree/main/skills/outreach-review) before sharing.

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
