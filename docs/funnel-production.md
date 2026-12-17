# Signup observation release — closed, not approved for production

This release adds a separate signed receiver and owner-only summary. It does not publish, conduct outreach, change human approvals, or establish payment/activation. All new flags default false. Existing result export, suppression and owner authentication remain in place.

## Boundaries

`POST /integrations/funnel/v1` accepts a strict nine-field production event with an exact-byte, source-specific HMAC. Website observations cannot create signup alerts. Native signup references are HMACs, not customer IDs. Visitor market and business country are separate; country is **not selected** until the native account has validated settings. Direct signups are unattributed. Counts are observations, not unique people or proof of abandonment.

The receiver uses Node 22 SQLite on the existing single-replica `/data` volume. Provision explicitly with `node scripts/funnel-storage.js provision NEW_DIRECTORY`. Missing identity/database, corruption or another writer fail closed for telemetry without disabling existing Growth routes. Never automatically recreate storage.

Limits: 500 website and 100 native new event IDs/day, five email reservations/day and twenty/rolling-seven-days across both countries. Alerts go only to info@ebenova.net and state that account creation is not verification, payment or activation. Unknown provider outcomes are held, not resent. A workspace gets one job even with alternate event IDs; different workspaces sharing a journey stay separate. An authenticated, CSRF-protected owner stop confirmation persists the pause. This is not a guarantee of exactly-once SMTP delivery.

## Recovery and retention

Raw observations expire after seven days, deduplication/stage records after thirty days, and aggregates/admission counters after ninety days. Maintenance uses startup expiry and a one-shot daily deadline. A backward clock cannot reopen email budgets.

The existing encrypted Growth snapshot includes the separate ledger **without raw event bodies**. Legacy backup bounds stay 1 MiB encrypted/4 MiB JSON. Only a receiver with funnel enabled uses an explicit 8 MiB/32 MiB bound. Before intake enablement, deploy the corresponding backup Worker and separately approve `FUNNEL_BACKUP_MODE_ENABLED=true`: it supports the larger envelope and tags new telemetry archives for seven-day expiry. Cleanup affects only correctly tagged expired archives, never pre-existing legacy archives. The existing R2 binding is used; no private recovery key belongs on Railway or the Worker.

Restore offline using `scripts/funnel-storage.js restore NEW_DIRECTORY ENCRYPTED_ARCHIVE production`, with `FUNNEL_RECOVERY_PRIVATE_KEY_FILE` pointing to the private offline key. Source, scope, recipient, GCM tag, digest, schema, identity, age and constraints are checked. Archives older than seven days are rejected. Restore never overwrites a directory. Expiry runs before use. Every restored ledger is paused and under a recovery hold; reserved outcomes become uncertain. No API clears this hold. Reconcile provider receipts, budgets and any newer stop state against independent records before a separately reviewed re-enable. A rollback must never delete/reprovision the ledger or downgrade while sending is on.

## Monitoring and enablement gates

`GET /health/signup-funnel` exposes only `{healthy:boolean}`. Uncertain/held email outcomes or recovery hold are unhealthy. Native source health separately flags holds and aged backlog; fixed incident codes join the existing operational bridge. New independent monitor connections are **not configured** by this code-only release. Configure/test them separately before canary.

The isolated synthetic rehearsal uses actual signed HTTP, native account code and durable storage, with simulated Resend receipts. Native PostgreSQL independently proves transactional notifications, claims, lock-timeout isolation and startup catch-up. No real email is sent by the rehearsal.

The approved hosted Cloudflare rehearsal passed on 2026-12-17 UTC: real D1 capture, automatic Queue delivery, receiver retries, exact-byte replay, enqueue-outage recovery, DLQ quarantine and raw expiry. The non-public Worker, two queues and synthetic database were removed and their absence independently verified. Seven operator commands and 48 test queries were used, with zero real emails/provider calls. Local Miniflare limitations remain documented but no longer block the provider-adapter gate. Production resources/credentials and provider-bound monitoring/backup checks still require their separate rollout gates and approval.

Use the exact source commits and checksums in the external production-release.json. Approve resources/credentials, closed code, and canary enablement separately. Preserve existing payment, number, client and demo settings verbatim. No historical backfill or existing-client enrollment.

## Hosted backup and independent alert evidence — 17 December 2026

The existing staging backup Worker was temporarily exercised against only a unique synthetic R2 prefix. Actual immutable upload and readback matched a 1,736,835-byte encrypted envelope, exceeding the former 1 MiB bound. Its protected native download returned the same hash and length, and an unauthorized request returned 401. The locally retained ciphertext with that exact hash decrypted offline and restored to separate native SQLite: both email reservations survived (one accepted, one uncertain), with pause and recovery hold enforced and zero raw event bodies archived. The private recovery key was not uploaded. This proves ciphertext equivalence through native server readback; it is not a claim that the client downloaded a fresh R2 object.

A real scheduled invocation was observed. Injected readback failure produced BACKUP_FAILED and HTTP 503; recovery produced BACKUP_VERIFIED and HTTP 200 without refreshing the original snapshot capture time. An independent UptimeRobot monitor delivered actual DOWN and UP emails to info@ebenova.net at 07:25:56 and 07:31:00 UTC. These were incident notifications, not merely test-notification samples. The completed QA monitor was then paused; existing monitors were unchanged.

Tagged synthetic archives expired with capture disabled, while an untagged synthetic legacy archive remained. The unique prefix was emptied, the original staging Worker version `8b9b8475-576d-43f9-8efb-19f22343fe34` and its empty schedule restored, and the temporary test route independently returned 404. Production backup version `5678c938-259b-407a-b0a7-328493e279f2` remained unchanged.

Fresh Insights verification: 1,200 passed, one existing skip, zero failures; the focused backup/monitor set passed 32/32. Evidence is retained in the release execution packet. These staging checks clear the implementation rehearsal gates; they do not configure production intake, credentials, new database grants or live independent funnel monitors.
