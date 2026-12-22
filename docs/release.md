# Release checks

Keep a record of the commit, runtime, OS, browser builds, installer checksum and results. Recheck after a change to any relevant input. Use sample data in fresh local folders. Keep test output, browser profiles, logs and binary builds out of Git.

## Source and demo

1. Check the intended base branch, all incoming commits and author metadata. Inspect the tracked files, links, sample data, screenshots and license notices. Check any connected deployment hooks before publishing a branch.
2. On a clean checkout use a supported, patched Node 24 release. Run the sequence below. Review audit findings and investigate failures on each affected engine. Keep the Windows packaging checks separate.

```sh
npm ci
npm audit
npm run build
npm test
npx playwright install chromium firefox webkit
npx playwright test --browser=all
```

3. Check that the developer story stops after prior contact and that the designer's message is a sample and remains unsent. Try both keyboard and pointer. Check focus, zoom, narrow layouts and error recovery. Verify that the practice build makes no private API calls. Only `dist/` is intended for static hosting. Never host `local-dist/`, the workspace server or any data directory.
4. Verify both GitHub Actions jobs on the exact candidate before merging. Check any approved hosted preview separately. A successful check on an older branch cannot establish a result for the candidate.

## Windows pilot

Follow [Windows packaging and recovery](windows.md). Verify the Node download against [upstream checksums](https://nodejs.org/dist/latest-v24.x/) and check the executable's publisher. Compare the bundled files and notices with the reviewed inputs. Rehearse an interrupted update and a normal upgrade from a known, trusted compatible pilot.

For a cross-version rehearsal, build the current installer first. Supply an older local installer with its independently recorded SHA-256. This executes both installers' setup logic in temporary folders. Use only builds you trust.

```powershell
npm run smoke:windows -- "C:\Testing\Previous\CompanyWatchSetup.exe" "<previous-sha256>"
```

The exercise creates a sample draft and backup with the older build. It upgrades, reopens the draft, records an opt-out and reinstalls the earlier binaries. Restoration uses a new folder and requires reconciliation against the newer original. Check that the opt-out survives. This only covers versions with compatible storage and recovery logic.

Before distributing an installer, verify actual setup, Start menu, folder selection, session code, default browser, recovery and removal on a clean standard-user Windows machine. Complete the [participant and screen-reader checks](pilot.md). Decide on signing and review redistribution notices. Verify the final artifact after signing or any other binary change. Record limitations and support instructions alongside its checksum.

## Optional integrations

Use only approved public requests for live checks. Keep normal CI independent of external services. Check pagination, attribution, error handling and the cooldown without retaining real listings in fixtures. If advertising a local writing model, verify the cloud-disabled preflight and consent with a separately configured local model. Keep manual drafting available when the provider is unavailable.
