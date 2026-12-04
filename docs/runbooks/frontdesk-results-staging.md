# Front Desk results staging handover — December 3, 2026

## Implemented
Sandbox-only checkout-result contract and source-side adapter using Front Desk's verified `paidCheckout` interface. Signed exact-byte HTTP ingestion, fixed workspace/environment, five-minute signature freshness, four-KiB uncompressed body limit, strict fields, stable identity and atomic deduplication. Wrong stored workspace configuration fails before listening. A changed envelope under an existing identity is rejected; retries must resend the saved envelope.

The independent ledger survives restart and encrypted backup recovery. General state and dedicated authenticated API expose aggregates only; source workspace/session references stay out of those projections. No revenue is inferred: current source verification does not return payment amounts/currency. No marketing campaign attribution is inferred.

## Closed deployment
The sandbox receiver defaults off. Staging currently has none of these variables configured:

- `GROWTH_FRONTDESK_SANDBOX_WORKSPACE`: exact synthetic source workspace UUID.
- `GROWTH_FRONTDESK_SANDBOX_SECRET`: a new independent 32-byte hex signing credential, never a provider key or login password.
- `GROWTH_FRONTDESK_SANDBOX_ENABLED`: explicit `true`, only after the above are reviewed.

No credential was created or copied. `/integrations/frontdesk/results` returns 404 while off. The aggregate API requires internal sign-in and returns 503 when unconfigured. Production composition does not mount this receiver.

## Evidence
- Baseline suite exited successfully before changes.
- Watched missing-module test fail before implementation.
- Watched startup mismatch and changed-envelope regressions fail (6 passed, 2 failed), then pass after fixes.
- Final suite: **1,099 passed, 1 existing skip, 0 failed**, Node 22.23.5.
- Eight focused result tests cover upstream interface decisions, actual local HTTP, eight concurrent deliveries, authentication, scope/field/time/size rejection, protected API redaction, restart corruption, encrypted recovery and preservation of pre-existing store fields.
- Actual staging entrypoint boots locally with receiver off and authentication required. A local port collision was resolved by reserving an unused test port; no unrelated process was stopped.
- Independent reviewer confirmed both findings fixed; no remaining critical or important findings.

Tests used a simulated upstream `paidCheckout` implementation. They do not establish a real Stripe sandbox payment, actual producer deployment or live business outcome.

### Hosted release evidence
Draft PR [#107](https://github.com/dgtalquantumleap-ai/ebenova-reddit-monitor/pull/107), stacked on outcome-tracking PR #106. Code pin `2c2323a25eb9a0c45efe81b2937ae0be6fd01120`; isolated staging deployment `e356bde7-0a93-4077-9a31-c1ef24d8dfdd` succeeded. Hosted checks finished at `2026-12-04T02:48:46.646Z` (December 3 Alberta time).

Read-only before/after comparison confirms the entire prior protected state and all three complete profiles are unchanged: 11 saved packs, original seven editorial posts, nine profile proposals, synthetic campaign tracking and prior budgets/audits preserved. Closed receiver returns 404; unauthenticated results summary returns 401 and authenticated unconfigured summary returns 503. Publishing remains disabled. No provider API requests, new events or customer actions were made.

Production deployment identities remained unchanged during release: Insights `2dfa4a47-4290-47b9-9fe3-2f08db56f0bb`, Canada Front Desk `3c9e4983-fbb4-49f0-830d-adc8e8fbba79`, FieldOps/demo `1edc8ea7-7ee9-4571-9c5b-e116831540da`. No pending patches exist on those services.

## Still required for authoritative production results
1. Read-only verification of the exact internal Front Desk workspace and provider account/mode. FieldOps Emmanuel's business ID 5 is a different namespace; do not substitute it for a pilot workspace UUID.
2. Source deployment implementing durable post-commit outbox plus saved-envelope retries and reconciliation. Existing Canada source pin inspected: `a151d72d0964d523ce8e46ea9103fe9929772462`; do not modify master assuming it contains that pilot code.
3. Separate supported events for signup, activation and callback outcomes, backed by independent authoritative checks.
4. Explicit campaign/journey handoff captured at signup. Until present, results remain unattributed.
5. Reviewed live-mode contract and refund/reversal/revenue semantics, separate from sandbox counters.
6. Approval for a precise source production commit and dedicated signing credential before enabling any real export. No account-wide Stripe webhook is needed for this design.

## Rollback
Before any future enabled trial, disable ingestion first. This closed release can be rolled back to staging source pin `18cbbc9186c5a4551db9cacb9d5214d17eb4d251` and its preceding build command. With no receiver enabled, this release does not add records to persistent state. If an enabled trial later creates result records, preserve an encrypted current backup and use its matching validator-capable code; do not remove audit/ledger fields manually. Production, existing monitors, seven original posts, nine business-profile proposals, clients, bookings and demo routing are excluded.
