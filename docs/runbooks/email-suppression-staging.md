# Acquisition suppression — closed staging runbook

Scope: Ebenova-owned promotional outreach only. This branch is NOT a production deployment. Existing transactional email, clients, monitors, Growth drafts and Front Desk are excluded. No sending transport is included. Recurring outreach remains PAUSED.

## What is implemented

- `lib/email-suppression/workflow.js`: owner-bound contact-basis records, exact subject/body-hash approvals, historical outbound-message identities, immediate owner-recorded stops, replay-safe provider receipts, recipient blocks and unmatched-event holds. Every decision includes `canSend:false` and `sendingEnabled:false`. Arbitrary `approved:true` is rejected.
- `adapters.js`, `svix.js`, `ingress.js`: official Svix 2.11.2 verification of raw Resend bytes (current/previous secrets), timestamp checks and durable dedup. Signature validation is distinct from sender/recipient/outbound correlation. Display-name senders supported; temporary/unknown bounces remain holds; provider suppression removals never release consent. Team-wide Resend suppressions are never written.
- Hostinger uses an authenticated metadata notification and an injected, scoped canonical mailbox reader. Webhook-supplied message text is ignored. Correlated exact-recipient DSNs require independent trusted-reader DSN validation; mailer-daemon text alone never proves a bounce. Ambiguous notices hold review. No raw email body is saved.
- `store.js`: per-directory in-process serialization, exclusive cross-process lock, synced hash-chain journal and acknowledged head, initialized identity with an fsynced sibling witness, explicit first provisioning/open-existing, pre-ack capacity rejection, disk-full/partial-write/tamper/stale-lock rejection. No automatic lock stealing, empty reset, compaction or evidence deletion. Linux directory fsync is required for eligible decisions; unverified platforms hold.
- `recovery.js`, `backup-job.js`: RSA-OAEP-SHA256/AES-256-GCM encrypted checkpoints, encrypted-object readback digest, persisted-status adapter contract, bounded failure/missed-checkpoint health with a fresh verified checkpoint required after worker restart, separate-destination restore with mandatory reconciliation marker. Private recovery keys are never part of hosted configuration.
- Manual CLI: `node scripts/check-outreach-eligibility.js path/to/request.json`, with trusted `SUPPRESSION_DIRECTORY`, `SUPPRESSION_OWNER`, `SUPPRESSION_SENDER`. Checks existing state and exact approval; always exits 2 while closed. No recipient is printed. No send/retry command exists.
- Private staging routes: `/api/growth/acquisition-suppression/state`, `/command`, `/check`, behind existing session/origin/CSRF checks. They accept only reserved synthetic `.test`/`.invalid` recipients. The server assigns the synthetic owner; caller-supplied principals are not accepted.

## Staging composition and safety

`growth-staging.js` explicitly provisions the first synthetic `acquisition-suppression/` with a sibling identity witness beside the existing Growth state. It never enrolls existing customers or uses the real acquisition sender. Production's `lib/growth/production.js` is unchanged. Provider ingress is an unmounted factory, exercised only by loopback HTTP fixtures; hosted staging exposes no provider webhook. A lost/corrupt/locked ledger leaves only suppression routes unavailable (503), without preventing Growth from booting. Never delete the sibling witness to reinitialize lost history. No live provider secrets, mailbox hooks, R2 buckets or alert emails are created.

The backup job's storage/status ports are tested using synthetic captured storage/status, including failure/missed-run behavior and a restart hold until a fresh checkpoint succeeds. This is NOT an operational recurring R2 backup or delivered email alert. Checkpoint age is unhealthy after 26 hours. Default backup readiness is false, so a disconnected backup status cannot produce eligible manual checks. Original Growth backups do not implicitly include this ledger.

`eligible` describes the validated closed-mode decision only; `canSend` is always false. Snapshot decisions are not atomic with an external manual send. This CLI cannot intercept direct Gmail/Hostinger/Resend connector calls. Keep all outreach paused until the real send path has a final shared check, idempotency and reconciliation.

## Recovery procedure

1. Keep acquisition paused, all send capability disabled. Preserve live journal, head, volume and any new stop notices.
2. Export a checkpoint and encrypt before storage; verify object readback and persist its receipt through a durable status adapter. Missing/failed status is unhealthy.
3. Decrypt only in an isolated recovery environment using the off-machine private key. Scope, digest, authenticated encryption, journal hash chain, identity and head must all validate.
4. Restore into a NEW directory. Existing destinations are rejected. Restore records a mandatory `.recovery-required` marker before replay; restored approvals cannot authorize outreach.
5. Reconcile every stop/complaint/bounce received after the checkpoint against trusted provider/mailbox records. Preserve the source ledger and dedup IDs. Never restore an older snapshot over a newer live ledger.
6. This version deliberately has no recovery-marker removal, suppression-release or review-dismissal command. A reviewed owner-only reconciliation/release procedure is a later release gate. Do not clear a marker or edit JSON to manufacture eligibility.
7. Roll back code only; keep the new journal/blocks. If old code cannot enforce these decisions, leave promotional outreach paused and disabled.

## Verification

Run under Node 22:

```
node --test --test-reporter=spec test/suppression-hardening-*.test.js
node scripts/rehearse-suppression-hardening.js
node scripts/rehearse-suppression-hardening.js --broken-ledger
node --test --test-reporter=spec test/*.test.js
```

The actual-entrypoint rehearsal inherits no provider credentials, uses disposable local state, SDK-signed fixture events and loopback requests, verifies one event despite retry, checks the manual hold and byte-compares original Growth state. Linux build additionally verifies directory fsync. No emails are sent. Published independent Svix signature example: https://docs.svix.com/receiving/verifying-payloads/how-manual . Actual Resend payload formats: https://resend.com/docs/webhooks/event-types .

## Gates before any production rollout

- Transfer this feature patch onto current production main, preserving newer unrelated features; do not promote the entire historical staging branch.
- Carry the separately tested staging dependency remediation into the production candidate. The original31-advisory baseline is resolved in staging by the security follow-up; production remains unchanged. See suppression-security-staging.md and its audit receipt.
- Approve and configure exact live acquisition sender/owner and historical outbound correlation imports. Unknown history must stay held.
- Approve exact mailbox/Resend endpoints and credentials separately; supply a bounded canonical mailbox reader with explicit DSN-authenticity guarantees. The generic reader port is not itself proof of a live integration.
- Approve separate bucket-scoped encrypted backup storage, durable status adapter, schedule, failure/missed-run monitor and recovery rehearsal. No new live storage or alert delivery is claimed here.
- Complete an audited reconciliation/release mechanism, capacity/retention planning and safe journal compaction/backup expiry before opening decisions or deleting history. Stops have no soft approval-list cap; the journal rejects an append before acknowledging a 100001st record and encrypted checkpoints a 16 MiB plaintext ceiling. At limits, remain closed and reconcile, never drop opt-outs.
- Separately approve production deployment. Sending and recurring outreach must remain off throughout migration and rollback.

The previously deferred error-response formatting issue is resolved in the staging security follow-up: suppression responses explicitly include sendingEnabled:false and canSend:false, including shared auth/parser failures. Unrelated APIs retain their existing contract.
