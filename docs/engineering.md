# Engineering notes

## Mobile walkthroughs

The developer case starts on hold. A later source resolves the location, but a previous reply still rules out another application. The designer case starts with a product announcement. A separate invitation makes an introduction appropriate.

<img width="320" src="blocked.png" alt="A previous reply on role FT-27 blocks another form, separate email and follow-up."> <img width="320" src="design.png" alt="Kit switches the closing question on an unsent note to offer a volunteer map, with a reminder to check permission.">

## Source and decision contracts

| Input | Use | What to verify |
| --- | --- | --- |
| Manual HTTPS page | Save an employer, invitation or vacancy reference offline | Check ownership, hiring instructions and current status yourself |
| Report or Jobicy search | Preview selected remote listings, compare provider IDs and record known expiry | Recheck the original. A missing result or partial search cannot prove closure |
| RSS or Atom | Keep a revision history, match project phrases, export a saved brief | Product news alone says nothing about hiring |
| Applicant evidence | Record an excerpt, check date, mandatory requirements, location and compensation | A person confirms accuracy, work rights, source permissions and guaranteed hours |
| Route and history | Compare published instructions and previous interactions before writing | Confirm identity, aliases, replies, bounces and opt-outs even when the local ledger looks empty |

Two links to the same job can disagree. A board’s broad “remote” label can hide country restrictions. Check the employer’s current instructions before marking location eligible. Group only confirmed references. The practice story shows a human conclusion about two sources. Local grouping does not establish that two titles refer to the same requisition.

[Screening](../server/screen.ts) checks exclusions first. Missing or stale required evidence holds a vacancy. With an explicit invitation and otherwise valid checks, unresolved location or required pay can leave an exploratory inquiry. For qualified jobs with a documented fit assessment, skills contribute 30%, experience 25%, working style 15% and career goals 30%. Scores reflect the operator’s assessment. A score cannot clear a hold. A shared name can stop unrelated employers in [contact review](contact-review.md). Resolve the ambiguity separately. There is no automatic override.

[The saved JSON example](../tests/fixtures/company-watch-v1.json) is synthetic. The local browser downloads a single object with a demo flag. The saved API returns an array without the flag. The optional [Developer Outreach Skills reader](https://github.com/ElaiElaiElai1113/developer-outreach-skills) skips demo briefs and reads extra proof only with explicit opt-in. In a sibling checkout, verify one research-only result with both commands. Only the second should include the verification sentence.

```sh
python ../developer-outreach-skills/research.py tests/fixtures/company-watch-v1.json
python ../developer-outreach-skills/research.py tests/fixtures/company-watch-v1.json --evidence
```

## Threat model and recovery

- Public visitors get a scripted React app with no workspace client, account, personal text fields or storage. The static build prohibits connection requests and form submission. It uses local fonts. A feed sample can be downloaded deliberately. A static host can still log normal page and asset requests.
- The local app trusts the OS account. Loopback and browser request checks reduce accidental cross-site access. Other processes can access the server and unencrypted files. Keep the workspace outside source control. Never configure feeds containing credentials, private addresses or links you do not trust. Treat remote text and imports as untrusted evidence. Jobicy restricts the destination. Both clients reject non-public DNS answers, pin checked addresses per HTTPS connection and refuse redirects. Feed checks require public hostnames on the default HTTPS port.
- Local feed membership lives in `subscriptions`. Removing a subscription keeps the v1 source, checks and revisions. Deduplication uses the parsed URL without fragments, preserving paths and queries. Configured feeds take precedence. Paused feeds keep their history and skip network requests. No feed is fetched at entry or startup.
- Stop the server and copy the whole workspace before upgrading. Rehearse the new version against an isolated copy. Compare saved revisions, notes and restrictions. After failure, preserve the failed copy and restore the stopped backup with its original version. Reconcile newer interactions and opt-outs before any contact review. An outdated backup can miss a reply.

## Testing and contributing

Run [the build and suites](../README.md#tests) with Node 24. Dependency and browser installation require network access. Ordinary tests use synthetic temporary homes, injected provider responses and local HTTP. No live provider, messaging account, skills checkout or user workspace is required.

| Coverage | Checks |
| --- | --- |
| Node | Concurrent saves, replay, expiry, malformed data, prior contact, drafts, restrictions, cooldowns and retries |
| Release | Earlier feed schema, stopped-copy rollback, v1 golden brief, public bundle paths and markers, PNG metadata |
| Chromium | Keyboard and preset edits, 1360 and 390 CSS pixels, extra 320 practice pass, demo reset, timeout recovery, export and local journeys |
| Desktop | [Windows smoke](windows.md#maintainer-build-and-checks), offline guide, keyboard-only browser journey at 320 and 1280 pixels, unsent draft across restart, restore and opt-out checks |

To refresh screenshots, set the environment variable `CAPTURE` to an empty directory and run `npx playwright test tests/demo.spec.ts`. Inspect `comparison-1360.png`, `blocked-390.png` and `design-390.png` before copying them to this folder as `demo.png`, `blocked.png` and `design.png`. Use fictional inputs only. Viewport emulation cannot establish hardware or screen-reader support.

Keep changes focused. Include a reproducer and regression test. Describe the decision that changed and which environments were checked. Before publication review the diff, author metadata, dependency lock, workflow action versions, archive and every static asset for private data. Automated string checks cannot establish that a story or screenshot is safe. Check hosting hooks and publish only the approved revision and target. Confirm hosted CI and repeat the sample journey on the actual deployment separately.

For the Windows guide images, run `npx playwright test --grep "offline first inquiry"` and inspect the fictional `first-steps.png` and `inquiry.png` under `test-results/` before copying to `docs/`. Run the PNG metadata check again. [The pilot protocol](pilot.md) tracks the human checks separately.

## Change log

**Unreleased** adds a local employer list, manual and imported references, optional Jobicy discovery, evidence and eligibility review, route checks, unsent writing versions and interaction history. The static build adds two guided practice stories alongside the feed inbox. The original feed review and `company-watch/1` export remain available.
