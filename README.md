# Company Watch

Find employers, check whether they welcome introductions and draft an inquiry. Keep evidence, work samples and contact history on your computer. Company Watch never sends messages or applies for you.

**[Try the interactive feed demo](https://company-watch-blush.vercel.app/)** · [Write your first inquiry](docs/first-inquiry.md) · [Build from source](#one-minute-practice)

The hosted link covers the original feed walkthrough. The two stories below are included in this source build. The [Windows x64 desktop pilot](docs/windows.md) includes offline instructions and manual drafting. It is unsigned and has no public download. First-time user and screen-reader testing remain [open](docs/pilot.md).

![A job board and a careers page describe one Fernwick Transit opening. A later update confirms Finland and a scanner test illustrates the required experience.](docs/demo.png)

## One-minute practice

Use Node.js 24 LTS and npm from the repository root.

```sh
npm ci
npm run build
npm run demo
```

Open the loopback URL printed by Vite. Use **Reset demo** to start over.

1. **Developer** starts with two references to one role. Choose **Reveal careers update** to resolve the location hold. Compare the ticket scanner test to the role. Choose **Check contact history** to discover why the reply blocks a duplicate application.
2. **Designer** starts with a launch announcement. Choose **Read the invitation** to see what changed. Switch between asking about timing and offering a sample. Check permission before sharing any work.
3. In **Feed inbox** choose **Run check**, then open Northline. Compare its previous reservation flow with group bookings. Save the update, simulate a timeout and retry. **Saved** still contains one revision. Export a sample brief.

The stories are scripted illustrations. They use preset choices and in-memory state. Only `dist/` is for static hosting. Keep `local-dist/`, the server and workspace private. See [mobile examples and engineering notes](docs/engineering.md).

## Find paid client work

Choose **Find clients** in the [private workspace](#start-an-employer-list) to review buyer requests, agency partnerships and referrals. The [client pipeline guide](docs/client-pipeline.md) covers discovery links, feed suggestions, private skill imports, matching services, source reporting and payment records. Contact permission stays separate.

## Start an employer list

After building, stop the demo with Ctrl+C and run `npm start`. Open the printed local address and use **Add company** to save a public HTTPS reference. Select a result to record the next check, dismiss it or restore it. Group matching listings only after verifying they refer to the same employer. **Feed inbox** opens the existing revision history.

Use a trusted, single-user computer. The local database is unencrypted. For regular use, choose a private [workspace folder](#use-your-own-feeds) before first start. Manual entry, file import and writing work offline. A search sends your filters to Jobicy. A feed check requests each active feed. Opening external links visits those sites. The optional [Developer Outreach Skills](https://github.com/ElaiElaiElai1113/developer-outreach-skills) reader runs separately. [Local Ollama rewrites](docs/contact-review.md#optional-local-rewrite) are off by default and require permission for each excerpt. Company Watch has no mailbox connection.

An empty home starts without feeds. To preview a local UTF-8 JSON report (under 10 MB, up to 2,000 entries), use **Import report**, review any partial coverage and select individual Jobicy references. No pages are fetched during import. Previously recorded URLs stay saved with their notes. A report uses this structure (illustrative data only).

```json
{"checked":"2026-01-01","failures":{},"results":[{"portal":"jobicy","company":"Example","title":"Designer","url":"https://jobicy.com/jobs/123-example"}]}
```

Add an optional `paused` array of lowercase provider names or domains to config.json to skip them at import. Keep the app private. Shut it down before backing up the entire home. To roll back, stop the app, preserve the newer home separately and restore a complete backup with its corresponding version. A missing configuration in an existing home stops startup to avoid losing state.

## Set up a local profile

Use **Practice with a sample** to try practice cases in memory, or choose **Start my search** in an empty list. **My profile** is available at any time. Existing workspaces open directly. The source build uses the home selected at startup. To switch folders, stop the server and follow [the workspace instructions](#use-your-own-feeds).

Enter the current code in `private-session.txt` to open the profile. Reload to lock it again. You can skip setup, skip the résumé or save just your preferences. Until you review the employer’s evidence, listings stay in research. Required preferences add eligibility checks. A known mismatch excludes and an unknown match holds. Preferred matches order qualified jobs before manual fit scores. Undecided criteria have no weight. Your time zone sets the review day. A configured pay floor or private gate locks pay settings and the review zone. After changing search preferences, check the evidence again. Older evidence remains in review history.

For work examples, enter your own task, action and result by hand or choose a UTF-8 text file or text-based PDF. PDF.js runs locally in a worker. Use files up to 2 MB, ten pages and 60,000 characters. A PDF has an eight-second processing limit. Scans, passwords and unsupported files need manual entry. Review each suggested line against the original, edit it and confirm only your own actions. Only saved fields enter the workspace. Source files and unconfirmed suggestions are never uploaded or saved. Review examples under **Review evidence**. Check accuracy and sharing permission separately before quoting anything. Remove unwanted examples and save again. This leaves earlier drafts, evidence and backups intact.

## Find remote jobs locally

**Profession** and **Career stage** suggest places to look, examples to check and questions for employers who welcome them. For instance, pair graphic design with a recent graduate’s experience and an internship. Choose **Custom role** and enter any title under **Role**. The role and type of work have separate screening priorities. Changing guidance leaves these settings and contact restrictions intact.

Choose **Find jobs**. Use a preset for this search or type public keywords. **Use suggested keywords** fills in editable public terms. Your profile text is never copied into the query. Inspect the preview before choosing **Search Jobicy**, which sends the filters to the [Jobicy public jobs API](https://jobicy.com/jobs-rss-feed). Avoid personal information. The API covers recent remote listings and may miss employers or regions. Follow each original Jobicy link to verify availability. Only selected references enter research. They grant no approval to apply. For local jobs, internships or project work, try **Add company** with an official hiring page or [configure a permitted feed](#use-your-own-feeds).

Each workspace permits one manual pass per hour, including failed attempts. A pass requests up to three pages of 100 listings, at least one second apart. Each page has a 12-second timeout and 4 MB body limit. The app stores the last attempt, completion time, page count, recovery message and cooldown locally. It discards cursors and descriptions. After a partial result, save useful references before leaving. Use **Check availability** after the stated time, then start a fresh search. This honors longer provider retry delays. Use **Add company** or **Import report** offline. Add `"jobicy"` to `paused` and restart to disable searches and imports from this source.

A changed listing slug with the same Jobicy ID is treated as already saved. Searching also records earlier expiry dates for matching saved Jobicy references, even if you select nothing. The earliest confirmed deadline wins. Missing results never erase or close a record. Expired listings move to **Dismissed** after a search or reload, and screening excludes them. Confirm any earlier closure manually during evidence review. There is no scheduled refresh or separate status lookup.

## Check evidence before ranking

On a vacancy or invitation, expand **Review evidence**. Record the original URL and short evidence for the role, date, location, requirements and pay. Only enter a base amount after verifying that it is guaranteed. Comparisons use 52 weeks or 12 months per year. Enter confirmed paid hours per week to compare hourly and non-hourly rates. Foreign rates require today's dated source and units of the source currency per unit of the workspace currency. Manual scores require fit evidence and use the weighted values printed on each decision. Same-employer groups stay together. An invitation never qualifies as a job. Exploratory means eligibility or pay is on hold. No decision grants contact permission.

For dated email evidence, enable the [optional outreach-v2 check](docs/contact-review.md#optional-dated-hiring-evidence). Use [local contact review and writing](docs/contact-review.md) to verify the destination, save unsent versions and record confirmed outcomes. This workflow never sends or schedules messages.

Add an optional `screening` object to the private home’s `config.json` and restart. The following is a standalone example.

```json
{"screening":{"currency":"EUR","minimum":"15","inclusive":false,"timeZone":"Europe/Vienna","location":"Remote within Austria","preference":"Part-time"}}
```

Omit minimum for optional pay. Use decimal strings with up to eight fractional digits. The location rule is an operator confirmation prompt. Preferences inform the manual fit assessment. Deadlines require an exact timestamp including timezone. Refresh before acting. Decisions are recalculated on each list or save, and expire with the review day. Review history preserves earlier evidence and differences.

### Optional required private gate

Before activating a workspace that requires an external vacancy review, set a unique version string in `screening.gate`, such as `"test-rules-v1"`. Back up first. Enabling it locks that database to gated review. Removing the field stops startup. Change the version whenever external rules change.

1. Save the evidence, then expand **Private gate reference**. The digest binds the lead, review revision, facts, screening rules and source pauses.
2. Run your independent offline checks against those exact facts. Only after matching the row-level verdict, write the following array format to `gate-results.json` in the home alongside config.json. Keep it private. Replace the placeholders with the digest, actual review date, policy version, actual verdict (`pass`, `hold` or `exclude`) and reason.
3. Reload. A missing, unreadable, stale or ambiguous receipt cannot pass. Any change to the evidence requires a fresh decision. A receipt cannot override other failed criteria. This is a trusted local handoff, without signature verification. The app never executes external scripts.

```json
[{"digest":"REVIEW_DIGEST","checked":"2030-01-02","policy":"test-rules-v1","verdict":"hold","reason":"Hours still unknown"}]
```

## Use your own feeds

1. Create an empty private folder outside the repository and set `WATCH_HOME` to it as shown below. Without an override the app uses ignored `.watch/`. Run `npm start` after building.
2. Open [the local workspace](http://127.0.0.1:4317/) and choose **Feed inbox → Add or manage feeds**. Enter a company and a public HTTPS RSS or Atom URL. Only use feeds that allow polling. Exclude tokens, private addresses and credentials.
3. Choose **Add feed**. Startup and edits make no requests to publishers. Review the active list before choosing **Run check**. This checks every active feed, with up to three attempts each. Respect publisher limits. Stop the app with Ctrl+C.
4. **Remove** hides updates and saved briefs. Adding the same URL restores them. Feed subscriptions are stored in the local database separately from `config.json`. Configured feeds take precedence while present and can only be changed in that file.

For optional project matching and file-managed feeds, see [config.example.json](config.example.json). Edit your existing configuration with the app stopped. Keep your other settings. Replace example projects with your own work, exact phrases, verified contributions and optional public HTTPS links. Domains in `paused` also block feed additions and checks on subdomains. Use `"feeds"` to pause all feeds. Restart after editing.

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
  "name": "Sample court scheduler",
  "proof": "Added a regression test for group reservations.",
  "verification": "I checked that an owner and a guest with the same ID count as two participants.",
  "terms": ["group bookings", "participants"]
}
```

Save the relevant update and compare the original article with the example. A group booking announcement could suggest a useful test. It gives no evidence that the company has a bug. Verify the role and the contact route separately. Keep client details out of project notes and exports. The optional [private evidence queue](https://github.com/ElaiElaiElai1113/developer-outreach-skills#optional-company-watch-integration) can carry these notes into draft review.

### Turn a match into a natural introduction

Use the saved brief to remember what happened. Pick the detail that helps explain why you reached out. You can leave the rest in your notes.

For example, imagine Northline invites introductions from testers and has just added group bookings. A developer who worked on the sample scheduler above might write the following.

> I’m looking for remote QA work and saw your update about group bookings. I worked on something similar for a court booking app.
>
> In our app, a guest could have the same ID as the person who booked the court. I wrote a test to make sure both people still counted toward the group size.

The opening explains the job search. The second paragraph gives the reader a reason to consider the applicant. If a feed match feels forced, skip it. A verified staffing specialty or a role the team advertises may explain the connection better. Use the [cold email skill](https://github.com/ElaiElaiElai1113/developer-outreach-skills/tree/main/skills/cold-email) for the full inquiry and [review the wording and evidence](https://github.com/ElaiElaiElai1113/developer-outreach-skills/tree/main/skills/outreach-review) before sharing.

## Architecture

```mermaid
flowchart LR
  A[Trusted feeds] --> B[TypeScript worker]
  J[Jobicy search] --> B
  K[Manual references and report imports] --> D
  B --> C[Embedded PostgreSQL via PGlite]
  C <--> D[Loopback HTTP API]
  D <--> E[React workspace]
  E --> F[Saved feed brief]
  E --> I[Evidence and contact review]
  G[Test fixtures] --> H[Static demo]
```

The worker reads up to the first 15 usable entries per feed. A source plus GUID, Atom ID or link identifies the item. Changes to its title, summary excerpt or URL create a revision. A transaction compares the latest record and a unique hash includes the previous revision to support reversions. Repeated scans leave review decisions intact. One in-flight scan is shared. Transient failures get up to three attempts. An empty or malformed feed leaves earlier evidence in place. A new URL starts a new source history.

Matching uses normalized whole terms including phrases. A hit is a reason to inspect the original. Hiring, location eligibility and pay remain unknown. On **Saved**, export an individual brief to use with Developer Outreach Skills. Never publish your private configuration, database, exports or contact history.

## Local feed API

| Method | Route | Response |
| --- | --- | --- |
| GET | `/api/state` | Listed sources, pause status and last success, revisions, reviews and configured work examples |
| GET | `/api/saved` | Array of saved company-watch/1 briefs with matches |
| POST | `/api/check` | Updated state after reading unpaused feeds |
| POST | `/api/workspace` with `op: "feed"` | Add or remove a local subscription and return updated state. Requires the same origin and workspace token. |
| POST | `/api/review/{id}/{inbox,saved,dismissed}` | Updated state or 404 for an unknown revision |

Writes require the header `X-Watch-Action: 1`. Example of an empty workspace before checking a feed, with project examples omitted for brevity:

```json
{"changes":[],"health":[{"company":"Example","url":"https://example.org/feed","paused":false,"last":null,"attempts":0,"error":null}],"projects":[]}
```

## Tests

```sh
npm run build
npm test
npx playwright install chromium
npm run test:e2e
```

Build before testing. Release tests inspect both outputs, compare client licenses and restore an earlier feed database. The Linux workflow runs the Node and Chromium suites. The Windows workflow adds a three-engine check of practice, employer entry and keyboard drafting, then exercises the installer in temporary folders. Both use Node 24 and test fixtures. See the [release checklist](docs/release.md) and [contribution guide](docs/engineering.md#testing-and-contributing).

## Boundaries

Single-user local software. Keep the server on loopback, never expose it through a tunnel or host it publicly. Other processes on the same computer may read the API. Only configure feeds you trust, without secrets or internal URLs. No redirects, authentication or arbitrary website crawling. UTF-8 XML only, up to 5 MB, with a 12-second timeout per request. Summaries are truncated at 900 characters. Old changes remain in the local database. Removing a feed hides its records. Back up the private directory while the server is stopped. A first observation may predate the scan by months. Verify all external evidence before acting.

## License

Company Watch is available under the [MIT License](LICENSE). Third-party dependencies retain their own licenses. See [bundled notices](public/) for the fonts, icons and React.
