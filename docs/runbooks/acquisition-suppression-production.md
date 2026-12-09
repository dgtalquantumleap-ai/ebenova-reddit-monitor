# Closed production acquisition suppression candidate

Scope: Ebenova-owned promotional outreach from info@ebenova.net only. No send transport, outreach resumption, client notification suppression, publishing, billing or Front Desk changes.

## Composition

Built selectively on main 8ccc6216a1c1bb5c0c4ff3fc9ca3f90b93f65589. Current single/multi-workspace signup/payment tracking and UI remain intact. Adds owner-session/CSRF-protected state, command and check routes at /api/growth/acquisition-suppression. Owner comes from existing GROWTH_DESK_OWNER; sender is fixed in code. Errors return canSend=false and sendingEnabled=false. Missing/corrupt ledger holds only this feature.

Ledger initialization is explicit, never ordinary startup. After separate data/provisioning approval, run node scripts/provision-acquisition-suppression.js --initialize-closed-ledger only inside the single-replica /data service. It refuses an existing directory, witness or lock. Do not delete those to force initialization. /data/acquisition-suppression/ledger and sibling witness/status files are independent of Growth state/backups. No pruning, release or recovery-marker clearing is included.

## Exact default-off configuration

Initial closed code deployment requires RAILPACK_NODE_VERSION=22.23.4; root railway.toml now selects RAILPACK while preserving node start-all.js. Dedicated railway.suppression-production.toml adds clean-install/audit/tests if explicitly selected; no deprecated config-path API call should be assumed supported. Do not change any other service's launcher/collector switches. All new flags below remain false or absent in the first code release:

- ACQUISITION_SUPPRESSION_ENABLED=false
- ACQUISITION_HOSTINGER_ENABLED=false
- ACQUISITION_BACKUP_ENABLED=false
- ACQUISITION_HISTORY_RECONCILED=false

There is no sending-on flag. All checks remain canSend=false even with readiness satisfied. Recurring acquisition automation stays PAUSED. Direct mail tools cannot be intercepted by this code; do not treat it as authorization for manual sends.

## Source binding and honest limitations

The GET-only canonical reader uses the official api.mail.hostinger.com v1 metadata and text endpoints. It only accepts INBOX and a safe integer UID; redirects, large/truncated responses and identity mismatches fail. Unrelated sender bodies are not fetched. Exact opt-out wording is normalized to stop; other known-recipient text holds for review. Potential mailer-daemon/postmaster delivery reports are untrusted and create an ambiguous review, not an automatic permanent bounce. No raw body or provider credentials are journaled.

The receiver's opt-in contract is canonical-locator-v1: {mailbox:"info@ebenova.net",folder:"INBOX",uid:"123"}, authenticated by its dedicated Bearer secret. Hostinger's native webhook field layout has NOT been captured; public docs describe truncated metadata and do not establish this locator contract. Therefore do not attach a native hook or set ACQUISITION_HOSTINGER_CONTRACT=canonical-locator-v1 until its exact mapping is confirmed or a separately reviewed canonical relay exists. Unknown native envelopes are rejected, never interpreted as message truth. No promise of complete bounce detection is made. Reviewed manual stops remain available for uncertain evidence.

Later source configuration needs separately approved ACQUISITION_HOSTINGER_RESOURCE_ID, read-only ACQUISITION_HOSTINGER_READ_TOKEN, ACQUISITION_HOSTINGER_WEBHOOK_SECRET and confirmed contract. Do not copy the broad chat mail token. Confirm a least-privilege grant is actually available; otherwise source stays off. The connector sample and official SDK authenticate using Bearer; no read-only token was created or inspected here. Resend verifier/adapter is tested but production runtime intentionally does not mount it pending account-wide scope review.

References: https://www.hostinger.com/support/how-to-use-agentic-mail-in-hostinger/ ; https://github.com/hostinger/mail-api-typescript-sdk/blob/main/api.ts . Native event shape, genuine DSN trust, operational review/reconciliation and controlled send enforcement remain gates before outreach resumes.

## Encrypted backup binding

Same-process daily job starts only when its flag is true. Every restart starts unhealthy until a new encrypted checkpoint is written, read back and its digest verified. Persistent status does not bypass the fresh in-memory receipt. Failure/overlap/missed-run/status errors close readiness; less than64MiB local free space refuses archive writes. No private decryption key belongs on Railway.

workers/acquisition-archives.js is a separately deployable R2-bound storage gateway, not deployed here. It permits authenticated PUT/GET for acquisition-production digest-addressed encrypted objects only. Requests sign method/path/time/body digest with HMAC-SHA256; altered/stale requests fail; immutable retries read back the same object. No List/Delete or email function. It requires a new dedicated ARCHIVES bucket binding and ARCHIVE_SECRET; no existing bucket access. Client configuration: ACQUISITION_ARCHIVE_URL (approved HTTPS *.workers.dev origin), ACQUISITION_ARCHIVE_SECRET and ACQUISITION_BACKUP_PUBLIC_KEY. Show exact worker/bucket names, location, quota/cost and approval before creating resources. This native-binding design does not need S3 credentials on Railway.

/health/acquisition-suppression exposes healthy boolean only, with no-store required at external monitoring; unhealthy until ledger durability, source/history gate and fresh backup all pass. Independent alert-delivery setup remains a separate grant; no email test is part of this release. Existing Growth backups do not cover this new ledger. Retention/compaction/expiry are deliberately absent in the first closed release and must be reviewed before deleting evidence or enabling controlled sends.

## Recovery and rollback

Restore encrypted acquisition checkpoints into a NEW separate directory with the offline private key. Recovered stops/receipts remain under reconciliation hold. Never overwrite production ledger or clear recovery holds to pass a check. Preserve post-checkpoint events and reconcile against source before future release.

Production baseline deployment96c4114c-1b4c-4eac-9241-c8652ffff94a with its captured original Node/builder configuration is the rollback target, subject to refresh immediately before approved cutover. Preserve Growth state, new ledger/journal/head, sibling witness, recovery marker and stops. Disable only newly approved acquisition hooks/job flags; existing mail/client/provider settings remain unchanged. Old code without this feature cannot authorize outreach.

## Validation and approval

Fresh local Node22.23.4 clean install and dependency audit: zero advisories. Baseline after selective current-main port:1119passed,1existing skip. Final Windows and native Ubuntu Node22.23.4 suites:1130passed,1existing skip,0failed on each. Native directory fsync, process contention, recovery-hold health and encrypted separate restore passed. Actual api-server.js booted in an isolated directory with sentinel keys and network interception; homepage/health remained200 and new closed routes returned503. Final receipts and exact commit are in the external release manifest. One independent review found a recovery-hold health gap; regraded Important for monitoring, reproduced RED and fixed GREEN, followed by both full suites. Health responses now explicitly disable caching. All provider/storage responses are synthetic captures. No real source connection, R2 write, email, client data import or hosted deployment was performed. This document is not deployment authority.
