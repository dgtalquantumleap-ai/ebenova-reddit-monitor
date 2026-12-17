# Ebenova-only validation preparation — not activated

The first scope is the existing Canadian Ebenova workspace, not all Canadian or U.S. signups. Public website capture and U.S. capture remain false. No existing business is automatically enrolled. All production ingest/email/source flags stay false during preparation.

An existing workspace cannot generate a new-signup event. The prepared Canadian source therefore offers a verified owner's explicit **Run internal tracking check** action. It emits `internal_validation`, not `signup_created`. The receiver rejects other event types in internal scope. Validation updates its own type/job counters, never account, visitor or conversion totals. Its email is labelled Internal Ebenova tracking check and is fixed to info@ebenova.net. Repeated actions and lost acknowledgements do not add alerts.

Receiver configuration after separate connection approval:

- `GROWTH_FUNNEL_PRODUCTION_SCOPE=internal`.
- `GROWTH_FUNNEL_PRODUCTION_INTERNAL_ENROLLMENTS` is a strict list of one `{source:"canada",reference:"<source-HMAC-of-workspace-ID>"}`. Derive the reference privately using the dedicated source key; do not infer it from email or IP.
- Only `GROWTH_FUNNEL_PRODUCTION_CANADA_SECRET` is required. Do not connect U.S./website keys or create visitor D1/queues for this trial.
- A separate sending-access Resend key and stop-confirmation token are proposed only for Insights. No real key is created/copied by this branch. Domain restriction and its exact provider permissions must be verified at creation; sending access is not an arbitrary recipient allowlist. Code fixes the recipient to info@ebenova.net.
- Provision the separate `/data/growth/funnel-production-internal` SQLite directory explicitly. Never overwrite an identity or an existing ledger. Missing/corrupt state stays unavailable.

The native HTTP route requires the current workspace's session, exact Origin, a verified email, server-side workspace enrollment and an empty form body. It cannot target another workspace through request input. The source filters capture, delivery, health and expiry; unrelated legacy rows are retained. A missing scope or enrollment fails closed. `all` is an explicitly different future rollout, not the first trial.

## Backup and monitoring gates

The actual gateway's signed encrypted backup includes the internal ledger without raw event bodies. Local recovery verifies retained reservations and a paused recovery hold. The existing production R2 Worker already has the reviewed larger-envelope support, but `FUNNEL_BACKUP_MODE_ENABLED` remains false. It must be separately approved/enabled before the receiver includes a funnel snapshot, then a real tagged archive must be downloaded and restored separately.

The Canadian source's recurring off-machine backup is **not verified**. The prepared SELECT-only role and local source-archive fixture do not constitute a running backup job. Before activation, connect a dedicated two-table backup job, verify its target, encrypted R2 readback, independent missed/failure alerts and separate recovery. The November local Canadian account archive is not a recurring off-machine backup. Do not reuse the running U.S. backup credentials or modify its job.

Proposed independent monitors: receiver `https://ebenova.org/health/signup-funnel` and source `https://app.ebenova.net/health/signup-funnel`, email only to info@ebenova.net, five-minute intervals, initially paused. Disabled endpoint responses (receiver503/source404) are intentional before activation. Resume only after the corresponding enabled endpoint is healthy. Confirm provider free capacity first; do not purchase a subscription. Existing fixed funnel error codes already map into the Canadian central incident bridge; test their live receipt separately.

## Trial and stop

First deploy only the scope/validation guard changes, still closed. Validate the exact production workspace and its verified owner read-only. Approve source/receiver connections and explicit telemetry migration/backup grants separately. Complete the source recurring-backup gate, provision the empty internal ledger, enable backup envelope support, and verify live backup coverage before a canary.

The trial permits one owner-approved internal check and one labelled internal alert, never a customer message, charge, number purchase, booking, outreach or publication. Enable receiver ingest/email and the enrolled source only under explicit activation approval. Do not send a fake signup event for the old workspace. Verify the provider receipt **and** inbox delivery, and retain uncertainty holds instead of retrying ambiguous sends.

Stop the Canadian source first, then email dispatch. Keep the scoped receiver's backup/retention maintenance available until a final verified archive is secured. Current snapshots omit the funnel ledger when its receiver module is disabled: do not claim continuing ledger backup after setting ingest false. A long-term fully disabled state needs an explicit read-only archival/retention design before it can be considered covered. Restores remain paused/held; no automatic re-enablement. Roll back to the captured production commit without deleting ledgers or clearing budgets.

The execution packet records exact candidate commits, local tests and unresolved provider-bound gates. It is preparation, not permission to create credentials/resources or activate tracking.
