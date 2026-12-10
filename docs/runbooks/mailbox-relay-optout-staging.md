# Mailbox relay opt-out staging result — December 9, 2026 Alberta

## What is connected

Only Railway project `e66d82fa-8946-4b97-9b4d-cedfbb15a0d3`, staging environment `5b93b0c9-1fc2-4d7a-8118-9b1e9b9b65f6`, service `86cdcba0-86c6-45d1-9f8d-82c34d97350c` received the dedicated relay HMAC. Hostinger's mailbox token remains only on `ebenova-acquisition-mail-reader`. No provider token was copied to Insights.

Code pin `9460a93696707c4d155eed74e024e88661d4f9b9` is based on the previously deployed staging tree `f6fddfb`; it preserves the Growth entrypoint, UI, store, draft profiles and existing feature composition. No production merge occurred.

## Hosted evidence

Deployment `d53d5d9d-a105-4df4-838a-b79f94e1493d` succeeded. One-shot rehearsal ran in the mounted Linux staging container before normal Growth startup. Native synthetic notification entered loopback HTTP ingress; signed calls crossed to the deployed Cloudflare synthetic fixture for exact Message-ID lookup and canonical metadata/text. The fixture never uses the real mailbox token or a network provider transport.

Sanitized receipt:

```json
{"synthetic":true,"receipts":1,"optOuts":1,"restartPreserved":true,"unauthorizedStatus":403,"unmatchedStatus":503,"relayRequests":21,"canSend":false,"emailsSent":0,"recurringOutreach":"paused","directorySynced":true,"ledgerHeadHash":"b2532cd557e7898885ac36c0e51e3ec76506ab527cc55791de622e43324debad","growthStateUnchanged":true}
```

Retries included simultaneous duplicate notifications. Reopening the journal and repeating the notification preserved the same revision/state. `restartPreserved` refers to this reopened journal, not an asserted customer process restart. Invalid authentication produced no relay request; unmatched identity committed nothing. A valid synthetic stored approval could not override the opt-out. No email sender was invoked.

The durable synthetic ledger and receipt are separate under `/data/relay-optout-synthetic-20261209/`; they do not import real contacts or alter the original Growth state. The rehearsal compared the complete saved Growth file bytes before and after and observed native directory fsync.

## Verification

- Final local suite: 1,191 total, 1,190 passed, zero failed, one existing skip.
- Independently reviewed relay, fixture, rehearsal restart handling and dependency delta; no remaining critical/important finding.
- First candidate `77d4a8f2` failed its audit before replacement. Updated only existing transitive css-what to 8.1.0, preserved unchanged native libc lock metadata, reproduced/fixed deep-selector stack failure and tested actual Cheerio consumer compatibility. Local audit zero vulnerabilities; revised hosted build passed audit, full suite and existing suppression boot/recovery rehearsals.
- Production Insights deployment remained `e846404e-07a5-4b3c-a5dc-0afd8cf21822`, SUCCESS, with no staged changes.

## Final safety state and rollback

Cloudflare ordinary relay restored with `RELAY_ENABLED=false`, version `ed243613-f71a-46ca-86fa-bbc337c89a68`. Synthetic fixture is no longer deployed. Railway one-shot switch `GROWTH_RELAY_OPT_OUT_REHEARSAL=false`; original launcher `node growth-staging.js` restored. Shared HMAC remains configured for the prepared staging connection, with no live intake mounted. The actual Hostinger hook remains paused; no new hook was attached. Recurring outreach remains PAUSED, human approval remains required, publishing stays disabled.

Final cleanup deployment `befa9380-90b6-4f36-97db-b3393a610045` succeeded at the same tested code pin, with no staged changes. Independent HTTP checks returned relay503 and staging health200. Temporary plaintext HMAC files were removed; temporary HMAC memory was cleared.

To repeat a separately authorized synthetic check, deploy the expiring fixture only, use the existing exact staging scope and retain the ledger. Completed receipts are accepted only after journal reopening/head validation. Do not delete witnesses or suppressions to retry. To roll back code, restore the previous staging source pin and original launcher while retaining the volume and synthetic evidence. Never enable a live mailbox source, sender or history-readiness flag as part of rollback.

Live mailbox ingestion, historical reconciliation, backup readiness and production suppression activation are not established by this synthetic test. They remain disabled/separately gated.
