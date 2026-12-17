# Signup funnel and alerts — isolated staging

Owner-authorized scope: prepare Front Desk funnel tracking and event-driven alerts in Insights staging, with synthetic journeys and no charges, number purchases, customer messages or production changes. Human approval remains required; publishing is disabled and outreach paused. This does not resolve the separate real-sign-in email provider connection.

## What is available

The protected Growth Desk contains **From website visit to active receptionist**, with separate Canadian and U.S. counts for visits, signup clicks, starts, created accounts, simulated payments, simulated activations and journeys with errors. Missing subsequent observations are shown explicitly; they do not prove abandonment. Each stage counts distinct journeys. Out-of-order payment evidence cannot fabricate signup or activation. No revenue or causal marketing attribution is claimed.

Owner controls run one of five fixed synthetic scenarios: success, validation failure, checkout failure, activation failure or visit only. Twenty rehearsals maximum; five hundred event receipts maximum. Strict identifiers and typed events exclude emails, phone numbers, passwords, free text, URLs, raw provider payloads and caller-supplied verified flags. CA/US market is bound to each journey. No new dependencies or provider credentials.

`signup-funnel-sources.js` separates consented browser observations from server-owned account, payment and provisioner readers. Fixtures verify matching journey/market/reference, test mode, account verification, paid status, and an active receptionist with exactly one active synthetic number. Tests use controlled reader boundaries; no Stripe or Twilio API is called. These are staging fixture adapters, not installed live Front Desk emitters.

## Alerts and delivery boundaries

Signup, payment, activation and blocked-stage events produce deterministic in-app alert identities, one per journey and event type. They are derived from the durable event ledger when the owner loads/refreshes the desk; no scheduled scan or polling is used. A replay does not duplicate an alert, even after restart, a lost acknowledgment or restore. These are **in-app simulated alerts, not delivered email notifications**. Email delivery is explicitly `disconnected` because the correct sending account/credential has not yet been connected. No outreach or marketing sender exists here.

Existing owner sessions, same-origin and CSRF checks protect rehearsal and aggregate APIs. Business sign-in sessions do not grant operator access. General state replaces the raw new ledger with aggregates; the encrypted backup includes the ledger/audit. The separately tested HMAC receiver accepts only synthetic staging contracts, exact raw bytes, short-lived timestamps and bounded JSON. It is not mounted on hosted staging and no new signing credential/public ingestion route has been created. Production composition never injects the new funnel workflow.

## Persistence and recovery

The optional `signupFunnel` extension is backward-compatible with existing Growth state. Each receipt and rehearsal has a strict canonical shape and matching hash/audit; missing or corrupt state rejects on restart. Atomic store transactions serialize concurrent retries and bind request IDs to exact commands. A failed multi-stage rehearsal rolls back completely. Source retries must reuse their saved event ID and observation timestamp. Aggregate counts and alert IDs also deduplicate distinct delivery IDs for the same journey/stage. This is a bounded single-process staging ledger, not a production distributed analytics database, host-tamper-proof audit or durable external-email outbox.

Existing encrypted snapshots include the extension automatically. `scripts/rehearse-signup-funnel.mjs` boots the actual entrypoint with disposable state, runs CA/US and failed activation, verifies the original packs fingerprint, reads the signed encrypted backup endpoint and restores into a separate file. No sessions/keys are restored. Preserve the volume and ledger during rollback.

## Validation and next connection

Feature tests cover concurrent retries, source verification, consent, stage failures and incomplete journeys, market binding, strict privacy payloads, HMAC authentication, conflicting receipts, startup corruption, encrypted recovery, protected HTTP projection and actual frontend code against real HTTP routes including lost-ACK retry. The full repository suite must pass before staging deployment.

The live fields deliberately remain null / `connected:false`. Before a production release: wire consented website interactions and explicit journey handoff to the real Canadian/U.S. account services; admit authoritative post-commit signup, independently verified Stripe payments and readiness-confirmed provisioning using durable signed outboxes. Keep customer data out of analytics, distinguish bot/duplicate traffic and respect consent. Connect/test a dedicated operational-alert delivery channel, reconciliation and failed-delivery monitoring. Do not promote fixture events, synthetic recipients or browser claims into verified outcomes. No real customer signup, charge, number purchase or activation was tested by this rehearsal.

Rollback isolated staging source to `f25d655d289d9d3e61c20fae199e63f48cded1e6`, retaining all volume data, secrets and backups. That version ignores the new optional ledger; it must not be reset to replenish test capacity. Do not merge the stacked staging branch into main as part of this task.
