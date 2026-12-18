# Local contact review

Open an employer and choose **Route & contact history**. Save hiring evidence first to check a route. You can record a restriction at any time. Nothing is sent, submitted or scheduled.

- Check all names, messages, applications, receipts and exclusions before choosing **No previous contact**. Choose **Unsure** to hold. **Yes** and explicit history events create lasting restrictions. Use a brief evidence reference, never a message body.
- Use an employer's explicit invitation or application instructions. Confirm any linked destination and required subject. Email requires two independent official pages on the employer domain and confirmation that both publish the same recruiting address. A single source stays on hold. A required form produces a checklist only. Changing that requirement needs refreshed hiring evidence.
- Verify the saved facts and restrictions again each day. Confirmations reset for each new review. **Manual draft** is a contact check result only. An exploratory inquiry stays separate from a qualified vacancy.
- The operator establishes ownership, scope, independence of sources and completeness of history. The app does no DNS, mailbox or web checks. Potential matches across names, aliases, domains or inboxes stop preparation across roles. A matching name alone cannot prove prior contact. Investigate false positives outside the app. There is no override or automatic removal.

## Optional protected files

Keep the workspace outside the repository and accessible only to your account. Standalone mode uses the local workspace session and manual checks. Other processes on this machine can read the workspace token. Local data is unencrypted. Do not use shared machines.

In the private workspace config, add `"contacts": {"connected": true}` to require a history file. Add a `checker` string inside that object to require a dated route receipt as well. If a screening gate is configured, its identifier is the default checker. Any checker requires connected history. Enabling a requirement persists in the database, so removing required settings prevents startup. Restart after config changes. The protected mode rotates `private-session.txt` each server start. Enter its code when opening a contact review. Keep it private.

Place the following UTF-8 JSON files in the workspace folder. The examples use fictional values. Both files are read-only inputs capped at 2 MB and 5,000 records each. Replace the entire file atomically after checking the source records. Never replace missing history with an empty array. A genuinely empty history uses `[]`. Malformed or missing required files hold preparation.

**contact-history.json** contains one record per previous interaction or restriction. Optional fields are aliases (up to 20), email and domain. Allowed statuses are Sent, Applied, Reply, Bounced, Opt-out, Unsure, Pending and Excluded. On contact review, the database preserves unique restrictions even after a later file replacement. Back up the stopped workspace and reconcile current exclusions before using any restored copy.

```json
[{"company":"Ferry","aliases":["Ferry Studio"],"domain":"ferry.example","status":"Opt-out","checked":"2026-01-07","reference":"Request 14"}]
```

**route-results.json** is a manual record of an independent check against the exact saved details and current evidence. Copy the route digest shown after saving. Record the configured checker identifier, actual date, evidence reference and pass, hold or block. Only one matching current pass allows preparation. Also record any enduring restriction in history. Receipts are operator attestations, with no automated execution or signature validation.

```json
[{"digest":"<64 hexadecimal characters>","checker":"review-v1","verdict":"hold","checked":"2026-01-07","reference":"Check 39"}]
```

Use **Recheck records** after updating these files. A saved decision is a snapshot. Any future preparation must call `contactDecision(tx, "check", { id, leadVersion, version }, context)` inside the write transaction, compare the saved route, exact subject and writing scope, and honor the fresh screening and contact verdicts.