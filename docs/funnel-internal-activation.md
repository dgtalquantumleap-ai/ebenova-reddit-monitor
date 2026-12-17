# Ebenova-only validation preparation — not activated

## Verified target correction: December 17, 2026

The live read-only preflight disproved the earlier Canadian target assumption.
Workspace 86fefa18-cb54-4ca7-85ed-2215267afcc1 is an unverified billing rehearsal,
not the approved owner. Canada has no workspace for olumide@ebenova.net. Do not
enroll that ID or deploy the proposed Canadian source backup job.

The verified Ebenova Solutions workspace is in U.S. assisted activation:
e87bb52d-7370-40de-8435-f2ed8d1f9415, owner olumide@ebenova.net. The live preflight
confirmed ownership, verification and source capture false. The existing daily
U.S. encrypted backup completed a fresh run; the downloaded R2 object matched
the provider digest, and all 95 table manifests and sequences matched isolated
local recovery. This proves existing database recovery, not future funnel-table
coverage. After the approved additive migration, confirm backup-reader grants
on the new tables and repeat recovery before tracking activation.

The recommended first trial uses this existing U.S. internal workspace only.
Canada and website capture stay off. No customer is automatically enrolled.
Tracking activation requires a separate approval after closed source code,
connections and provider-bound backup/alert checks pass.

## Source and receiver connection

The source exposes the verified owner's explicit Run internal tracking check
action. It emits internal_validation, never a fake signup_created. The receiver
accepts only the exact source/reference and this type in internal mode. Validation
counts are separate from customer, visitor and conversion counts. Repeated owner
actions and lost acknowledgements produce one job and one labelled internal email.

Prepared receiver configuration:

- GROWTH_FUNNEL_PRODUCTION_SCOPE=internal.
- GROWTH_FUNNEL_PRODUCTION_INTERNAL_ENROLLMENTS contains one strict entry with
  source us and the dedicated source-HMAC-derived reference of the verified ID.
- GROWTH_FUNNEL_PRODUCTION_US_SECRET is shared only with the isolated U.S. source.
  Do not connect website or Canadian keys for this trial.
- GROWTH_FUNNEL_PRODUCTION_EMAIL_KEY has Sending access restricted to ebenova.net,
  stored only on Insights. Code fixes the recipient to info@ebenova.net; this is
  not claimed as a provider recipient restriction.
- A separate stop-confirmation token stays only on Insights. Source signing and
  handoff secrets differ; anonymous capture is ignored in internal mode.
- Explicitly provision /data/growth/funnel-production-internal. Never overwrite
  identity or state. Missing or corrupt storage fails closed.

The source route requires the current session, exact Origin, verified email,
server-side enrollment and an empty form body. It cannot select another tenant
through input. Delivery, health and expiry use the same internal scope. Missing
or invalid scope fails closed; all is a different future rollout.

## Backups with tracking off

GROWTH_FUNNEL_PRODUCTION_BACKUP_ENABLED=true is separate archival maintenance.
With ingest false it reads only the existing SQLite ledger, checks integrity and
identity, omits raw events, and preserves reservation/admission history without
changing delivery state. Capture time advances in the snapshot only; on-disk
state stays unchanged. Missing storage fails backup instead of omitting coverage.
Recovery stays paused/held and cannot reset budgets or resume sends automatically.

The R2 Worker needs reviewed FUNNEL_BACKUP_MODE_ENABLED=true for ledger archives.
This uses funnel/daily/YYYY-MM-DD.growthb separately from legacy daily/ files, so
today's old archive cannot substitute for new ledger coverage. The source coverage
header and matching coverage/expiry metadata are mandatory. Seven-day tagged
expiry scans both prefixes even after capture is disabled; legacy untagged
archives are not overwritten or deleted.

Download and separately restore an actual tagged production archive before
claiming coverage. A staged fixture or U.S. database backup is not that proof.
For backup-mode rollback, run the matching legacy backup again to reconcile its
mode-specific verified receipt; keep all ledgers and reservations.

## Alerts, trial and stop

Verify actual staging failure/recovery incident emails through the independent
backup monitor, not only a test notification. Preserve existing monitors and
credentials. Confirm free capacity before any new tracking monitor; no paid plan.

The trial permits one owner-approved validation and one labelled internal email
to info@ebenova.net. No customer messages, charges, number purchases, bookings,
outreach or publishing. All source/ingest/automatic-email switches stay false
during preparation. A labelled manual delivery check does not enable dispatch.

Stop source, then automatic email; leave read-only backup maintenance active until
a final verified archive is secured. Keep publishing disabled, outreach paused
and human approval required. Restore into a new paused/held ledger; never clear
deduplication or budget history. The execution packet records exact commits,
rollback versions and live evidence. Preparation does not activate tracking.
