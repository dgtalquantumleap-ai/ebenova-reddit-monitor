# Next-signup event verification — prepared, not deployed

Production still runs approved PR127/e6d6972. It has the attention read model but no next-signup observer. This change adds an observer inside the existing authenticated event receiver and an owner-only receipt in Growth Desk. It creates no account and sends no email or external notification. It does not wake this chat automatically.

## Behavior and evidence

Set `GROWTH_FUNNEL_ATTENTION_VERIFY_AFTER` to the exact activation UTC timestamp on Insights only, with attention enabled and scope all. Leave production email false. The first newly recorded Canadian/U.S. signup_created with both occurrence and receipt after this timestamp is evaluated against its exact native-source journey. Existing stage/account dedup prevents replay from triggering another report. The sanitized receipt is derived from the existing durable ledger; a restart does not reset the first recorded signup. One sanitized log is emitted on arrival during normal operation. A crash after commit can lose that log, but the owner receipt is reconstructed from the ledger.

Linked prior signup start or validation failure plus matching completed journey produces `verified`. Missing earlier native linkage produces `linkage_limited`, never a full pass. The check proves recorded account completion and clearing its own warning, not payment, activation, all unrelated warnings, or the UI's rendered pixels. It does not manufacture a validation failure when a real customer encounters none. Existing consent and missing-handoff gaps still apply. Production events do not independently attest human-vs-synthetic provenance; do not create QA accounts/events in this observation window or present them as customer proof.

The receipt is visible under Needs attention on the next explicit owner page read/refresh. There is no browser polling, task schedule, outbound email, customer message, provider call or new secret. This chat has no direct signup webhook wake-up capability. Live verification remains pending until a natural customer event is observed.

## Retention and recovery limits

Use a seven-day observation window. After seven days the check reports expired, requiring explicit rearming if no natural signup occurred. No silent extension or replacement of the selected signup. Receipt details use only the existing seven-day raw ledger, with no new storage or identifier. Sanitized backups deliberately omit those rows; recovery hold reports recovery_limited, never success or all-clear. Existing encrypted backups, budgets, tombstones and maintenance are unchanged. No migration or dependency.

## Release and rollback

This branch is stacked on the pinned PR127 candidate. Production deployment and setting its arming timestamp remain pending release review. Deploy only Insights, preserve its volume/configuration and keep `GROWTH_FUNNEL_PRODUCTION_EMAIL_ENABLED=false`, human approval required, publishing false and outreach paused. Never change website/Front Desk sources, clients, bookings or demo routing for this check. Verify authenticated waiting receipt and anonymous 401 without posting production telemetry. Remove only `GROWTH_FUNNEL_ATTENTION_VERIFY_AFTER` to disarm. If code rollback is necessary, repin e6d6972 and preserve the ledger, ingestion and retention.

Tests use temporary isolated ledgers, signed localhost HTTP and fictional events only. Tests cover link isolation, validation-to-completion, stale/internal exclusion, first arrival, duplicate IDs/account stages, restart, expiration, corruption, sanitized recovery, UI receipt wording, owner authorization and zero email attempts. The standard full suite is required before promotion.
