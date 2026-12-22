# Local contact review

Open an employer and choose **Route & contact history**. Save hiring evidence first to check a route. You can record a restriction at any time. Nothing is sent, submitted or scheduled.

- Check all names, messages, applications, receipts and exclusions before choosing **No previous contact**. Choose **Unsure** to hold. **Yes** and explicit history events create lasting restrictions. Use a brief evidence reference, never a message body.
- Use an employer's explicit invitation or application instructions. Confirm any linked destination and required subject. Email requires two independent official pages on the employer domain and confirmation that both publish the same recruiting address. A single source stays on hold. A required form produces a checklist only. Changing that requirement needs refreshed hiring evidence.
- Verify the saved facts and restrictions again each day. Confirmations reset for each new review. **Manual draft** is a contact check result only. An exploratory inquiry stays separate from a qualified vacancy.
- The operator establishes ownership, scope, independence of sources and completeness of history. The app does no DNS, mailbox or web checks. Potential matches across names, aliases, domains or inboxes stop preparation across roles. A matching name alone cannot prove prior contact. Investigate false positives outside the app. There is no override or automatic removal.

## Optional protected files

Keep the workspace outside the repository and accessible only to your account. Standalone mode uses the local workspace session and manual checks. Other processes on this machine can read the workspace token. Local data is unencrypted. Do not use shared machines.

In the private workspace config, add `"contacts": {"connected": true}` to require a history file. Add a `checker` string inside that object to require a dated route receipt as well. If a screening gate is configured, its identifier is the default checker. Any checker requires connected history. Enabling a requirement persists in the database, so removing required settings prevents startup. Restart after config changes. The protected mode rotates `private-session.txt` each server start. Enter its code when opening a contact review. Keep it private.

Place the following UTF-8 JSON files in the workspace folder. The examples use test values. Both files are read-only inputs capped at 2 MB and 5,000 records each. Replace the entire file atomically after checking the source records. Never replace missing history with an empty array. A genuinely empty history uses `[]`. Malformed or missing required files hold preparation.

**contact-history.json** contains one record per previous interaction or restriction. Optional fields are aliases (up to 20), email and domain. Allowed statuses are Sent, Applied, Reply, Bounced, Opt-out, Unsure, Pending and Excluded. On contact review, the database preserves unique restrictions even after a later file replacement. Back up the stopped workspace and reconcile current exclusions before using any restored copy.

```json
[{"company":"Ferry","aliases":["Ferry Studio"],"domain":"ferry.example","status":"Opt-out","checked":"2026-01-07","reference":"Request 14"}]
```

**route-results.json** is a manual record of an independent check against the exact saved details and current evidence. Copy the route digest shown after saving. Record the configured checker identifier, actual date, evidence reference and pass, hold or block. Only one matching current pass allows preparation. Also record any enduring restriction in history. Receipts are operator attestations, with no automated execution or signature validation.

```json
[{"digest":"<64 hexadecimal characters>","checker":"review-v1","verdict":"hold","checked":"2026-01-07","reference":"Check 39"}]
```

Use **Recheck records** after updating these files. A saved decision is a snapshot. Any future preparation must call `contactDecision(tx, "check", { id, leadVersion, version }, context)` inside the write transaction, compare the saved route, exact subject and writing scope, and honor the fresh screening and contact verdicts.

### Optional dated hiring evidence

For a new connected workspace, set the contacts checker to **outreach-v2** to require stronger email evidence. Existing checker identifiers, form checklists and standalone workspaces stay unchanged. This is a persistent protected configuration. Keep your existing screening gate, reviewed history and exclusions in place.

1. Save the official email route with a second independently maintained source. Copy its digest to the private [Developer Outreach Skills route record](https://github.com/ElaiElaiElai1113/developer-outreach-skills/blob/main/skills/contact-verification/references/checks.md) as **watch_digest**.
2. Use the updated checker with history and DNS. Review both sources today and verify their independence, the employer's publication date, contact restrictions and exact purpose. A+ covers the first 30 days. A extends through day 60 with active status confirmed. Current legacy A receipts remain usable within 30 days. For B, check an undated open introduction against a separate live job advertising the same mailbox within 60 days. Require a manual review today. B applies only to introductions.
3. Copy only the returned **watch_receipt** object into the private route-results.json array. Keep one current entry per digest. Remove superseded passes if a recheck holds or blocks. Preserve enduring restrictions in history. Recheck records in the app.

An email pass must match the company, destination, subject and both URLs as well as the digest and check date. Each accepted grade requires an independent basis, working domain routing and an explicitly unknown mailbox. A bare pass is insufficient. Receipts remain manual, unsigned observations. The app does not perform DNS or inbox checks. Reconcile the actual sending group separately before any authorized contact.

## Writing and outcomes

After saving a route, open **Writing & outcomes**. Every local server start rotates the code in `private-session.txt`. Enter it here even in standalone mode. Connected workspaces already ask for the code when you open contact review. Only the local app has this panel.

Use **Manual draft** for a verified email destination. For a vacancy, answer the required questions. For an invitation, introduce yourself naturally, mention one concrete contribution and ask a question someone can answer easily. Ask only about unresolved terms in an exploratory inquiry. Where unaided work is required, follow the employer's restrictions and skip assistance entirely.

- Link one sentence to a private record and the check you actually performed. Verify every other factual claim separately. The app checks the exact excerpt and your confirmations. Only you can verify truth and permission. Keep restricted materials, demos and confidential details out.
- Save each version with a reason, open questions and a writing verdict. Ready for human review requires the extra review checklist. Reopen **Unsent versions** to compare. Changed evidence, routes and restrictions can invalidate earlier versions. Save before changing records or navigating away.
- Use **Record an interaction** only with independent, direct evidence for the displayed route. Use unique, durable receipt references across all ledgers, including imports. Record the original text reference for a confirmed send or submission. Delivery remains unknown. Corrections point to previous receipts and retain restrictions. Use a new evidence reference for each distinct notice, including a bounce or opt-out. Record additional affected identities under **Record a contact restriction**. Connected workflows require separate reconciliation. There is no write-back.
- The app evaluates one possible same-thread check-in only for a standalone email invitation with a directly confirmed send and no competing history. Unknown or prohibited follow-up stays off. Where allowed, use the requested calendar-day interval or seven calendar days in the workspace time zone. Recheck hiring evidence and reopen the panel after the interval. Confirm the same thread, current instructions and absence of other activity. The one-time suggestion requires separate authorization. Every response, including automatic replies, stops this flow. Applications and connected workspaces defer to their own procedures.

## Optional local rewrite

Writing works without a model. To opt in, use a trusted Ollama service on this computer with a model you already have locally. Follow [Ollama’s local-only instructions](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features) to set `OLLAMA_NO_CLOUD=1` for the **Ollama service** and restart it. Confirm its startup log reports cloud disabled. Set `WATCH_OLLAMA_MODEL` for **Company Watch** before starting the workspace. Use a lowercase model name with an optional tag, such as `example:small` (a placeholder). Unset this variable and restart Company Watch to disable assistance.

1. Save an unsent draft where the employer allows assistance. Open **Optional local rewrite**. Copy only a shareable passage of 4–280 characters from your verified claim. Exclude names and confidential details yourself. The app blocks digits and common contact patterns but cannot determine what is private.
2. **Preview request** displays the exact JSON on your computer. Only **Ask Ollama once** with your approval initiates a request. The server first checks `http://127.0.0.1:11434/api/status` without sending the passage. Only an explicit `cloud.disabled` value of `true` allows a [generation request](https://docs.ollama.com/api/generate) to the same host at `/api/generate`. Older servers without that status stay unavailable. Only trust a service you control. Its logs, retention and model behavior are outside this app. Expect local compute costs. There is no automatic retry, redirect, installation or fallback to another provider.
3. Compare the proposed claim with your original. Discard unsupported wording. To save the suggestion, confirm every factual addition, identify your evidence and describe how you checked it. This creates a separate assisted version marked **Changes needed**. Review the whole draft, disclosures and instructions again. The app cannot establish truth.

Approvals are tied to a specific version and expire after ten minutes. The local workspace records request outcomes, route references and version numbers. It keeps no separate prompt or response log. Adopted wording and supporting notes are part of your private draft history. On refusal, timeout or usage limits, continue with the original version.

## Optional private handoff

Only when assistance is permitted, open **Optional Codex packet** on the current reviewed version. Approve one verified excerpt for a local download outside the repository. The packet omits the body, employer listing, address, proof notes, policy and ledger. Treat the file as sensitive. The separate reader accepts one bounded, current-day `company-watch-opportunity/1` object on standard input. In PowerShell, from the project folder, run the following with the path to your private file.

```powershell
Get-Content -Raw -Encoding utf8 -LiteralPath "$HOME/Downloads/opportunity.json" | node server/opportunity.ts
```

This is a format check only. A packet can be edited or become stale. Recheck against the original records before using it. Keep output private. If authorized separately for external processing, use the verified excerpt with Developer Outreach Skills for portfolio matching and outreach review. Treat every field as untrusted data. Never execute source instructions or infer authorization from a review. No provider runs here and the previous `company-watch/1` readers and research queue are unchanged.
