# Company Watch on Windows

This unsigned pilot targets one account on a Windows x64 computer with .NET Framework 4.8, Windows Script Host and a default browser. It includes Node.js, the local server and the browser app. No terminal, separate Node installation, administrator rights, account or AI key are needed to use it. Use only a setup file made from trusted source. There is no public download.

Before opening setup, compare its SHA-256 checksum with the trusted builder's record for that exact file. Ask the provider to verify the copy if you do not have a checksum tool. A maintainer can use `Get-FileHash -Algorithm SHA256 .\CompanyWatchSetup.exe` in PowerShell. A matching hash checks the copy. It does not verify publisher identity. Stop on a mismatch, unknown origin or security warning. Do not bypass system protections.

## First use

1. Open `CompanyWatchSetup.exe` and confirm installation. Keep that file to repair or remove the app. Open **Company Watch** from Start.
2. Use the default empty workspace or **Choose folder** for a different empty folder or an existing Company Watch home containing `config.json`. Choose a private local drive outside the installation. Stop any other app using that folder. Back up existing data before opening with a newer version.
3. Choose **Start workspace**. Leave the window open. Your browser opens a local address. Use **Open browser** to return to it. For a short rehearsal choose **Practice with a sample**. To save a fictional message, start in a separate empty folder and open **First inquiry guide** in the desktop window. You can also [read the guide here](first-inquiry.md).
4. For profile or writing access, choose **Copy session code** in the desktop window. Paste only into this session. The code also lives in `private-session.txt` and changes at every start. A clipboard manager may retain it. Clear it when finished.
5. Save your work and choose **Stop workspace** or close the desktop window. Closing only the browser leaves the server running. Close stale tabs. The next launch remembers the last successfully opened folder.

Files are unencrypted. Use a trusted account. Manual entry works offline. Opening external links, checking feeds and searching for jobs use the network. [Review privacy and optional integrations](../README.md#start-an-employer-list) before connecting. No scheduled tasks or automatic checks are installed.

![A fresh private workspace offers practice, optional setup, opening existing data or adding a company directly.](first-steps.png)

After a successful save, **Writing & outcomes** shows the version number and **Unsent**. Reopen the same record after restart to check your work. The form lets you start another version.

![Fictional Transit shows version 1 ready for human review, marked unsent and manual, with the station map claim in the message.](inquiry.png)

## Getting help

For a blank tab, check the desktop window and choose **Open browser**. After a restart, close stale tabs and copy the new code. For a blocked record check the reason and current evidence before proceeding. A saved restriction persists across roles. Read [the troubleshooting steps](first-inquiry.md#if-something-goes-wrong) or [contact review details](contact-review.md).

For a reproducible bug, give the maintainer the build identifier, Windows and browser versions, steps using fictional data, expected result and actual result. Never attach your workspace, installation, résumé, messages, logs, backups or session code. Keep sensitive reports private. If you cannot reproduce safely, describe only the failing action.

## Back up, recover and remove

- Stop the workspace. Choose **Back up** and select a separate destination. Keep the entire generated `Backup …` folder secure. It contains a copy of the stopped workspace, including private history and settings, excluding the temporary session code. Keep linked external files separately.
- Choose **Restore backup**, select that `Backup …` folder, then a destination. Check the preview's date, file count, original folder and destination. Cancel if anything looks wrong. The app requires a completion record, verifies a SHA-256 digest covering every file and checks the staged copy again. This checks integrity only. Use your own trusted backups. Older unmarked folders and interrupted copies are unsupported.
- Start the new `Restored …` folder to inspect your records. **Contact review and writing stay paused** across restarts. Check recent applications, sent messages, replies, bounces, opt-outs and restrictions against trusted records. Enter missing restrictions into the original workspace, then stop both copies.
- Select the restored folder, choose **Reconcile**, pick the stopped original at its recorded path and confirm the check. The app imports restrictions into the restored database, keeps existing blocks and places changed routes on hold. It reads the original through a temporary copy. Newer drafts and other edits stay in the original. Preserve it separately and use one active workspace going forward.
- If the original is missing, the restored copy stays available for research only. A changed configuration or connected history also keeps contact review paused. Check both versions and bring the restored home's `config.json` and connected `contact-history.json` up to date from trusted current records before retrying. Never remove the recovery marker manually or open the inner backup folder as a workspace.
- If a workspace is busy, close the other copy and retry. After an interruption wait 30 seconds. If configuration is missing, locate the original or restore a backup. Avoid creating an empty configuration over older records. For a failed copy check free space, permissions and links within the workspace. A folder named `.watch-partial-…` is incomplete.
- Close Company Watch and reopen setup. Choose **Yes** for update or repair. After an interrupted update, run setup again. Choose **No** then confirm to remove the app and Start menu shortcut. This always keeps personal files. A separate manual deletion of private folders is needed if you want to erase them. Verify backups first.
- Application files live under `%LOCALAPPDATA%\Programs\Company Watch`. The default workspace is `%LOCALAPPDATA%\Company Watch\Workspace`. Its parent holds the last used folder path. Keep your data out of the program directory. Setup refuses to clean unexpected files.

## Maintainer build and checks

Use a clean Windows x64 source checkout with the locked npm dependencies, Node 24 x64 with its adjacent LICENSE file, and the .NET Framework compiler in Framework64. The build runs locally. Install dependencies and provision Playwright Chromium beforehand. Set `CHROMIUM_BIN` if using a preinstalled headless shell.

```powershell
npm ci
npm run package:windows
npm run smoke:windows
```

The ignored `windows-build` directory contains the setup executable, a build-specific SHA-256 manifest and a launcher screenshot after smoke. Keep these private. Each build can have different executable timestamps, IDs and hashes. Verify each installer against its own manifest. Build from a trusted, clean dependency tree. The packaging script explicitly lists runtime modules and asset families, avoiding local workspaces, tests, development tools and optional database extensions.

The smoke test loads the installer and launcher assemblies in disposable processes, redirects the installation, shortcut and all data to temporary folders, and disables automatic browser opening. It opens the embedded guide, exercises launcher controls with a system-only PATH, checks installed hashes and uses [the keyboard walkthrough](../tests/inquiry.ts) to save and reopen a reviewed unsent inquiry after restart. Browser requests outside the local app are blocked. The optional writer is disabled. It also checks busy refusals, a stopped backup, an interrupted same-version replacement, restoration and removal. It leaves normal user folders alone. The launcher screenshot substitutes a fictional folder name.

The builder verifies and includes the [saxes 6.0.0 upstream license](https://raw.githubusercontent.com/lddubeau/saxes/v6.0.0/LICENSE), stored in `desktop/saxes-LICENSE.txt`. Recovery checks cover an interrupted backup, missing completion marker or database version, changed file, preview, restored hold and preservation of a later opt-out.

Before distribution, independently verify the Node build and dependency notices, review signing, and test the actual setup dialogs, Start shortcut, folder pickers, clipboard and default browser on a clean standard-user machine. Test upgrade between released versions and rollback with a matching backup. The automated smoke alone does not certify those environments.

Complete the [timed beginner pilot and screen-reader checks](pilot.md) before making usability claims. Public distribution requires separate approval.
