# Observed website and signup funnel — staging only

The website preview and native Front Desk signup transaction send signed, minimal events to `/integrations/funnel/observed`. This is separate from the synthetic funnel ledger, existing drafts, payment results and production analytics. An observed account is not a paying customer or an activated receptionist.

## Scope and connections

- Receiver: Insights Growth Staging, service `86cdcba0-86c6-45d1-9f8d-82c34d97350c`, environment `5b93b0c9-1fc2-4d7a-8118-9b1e9b9b65f6`.
- Website: only `ebenova-currency-preview.utsutc.workers.dev`, using retained current marketing assets. `ebenova.net` is not changed.
- Signup: only `signup-clarity-synthetic-staging-staging.up.railway.app`, service `071d31ec-1142-4532-b6cc-bffa70871280` in environment `aa6dd2bb-126f-4b3e-81f5-f2adce232c98`.
- Separate random HMAC credentials authenticate website and signup sources. A third credential authenticates the consented website-to-signup handoff. Never reuse provider credentials or the owner password.
- Receiver variables: `GROWTH_FUNNEL_WEBSITE_SECRET`, `GROWTH_FUNNEL_SIGNUP_SECRET`, `GROWTH_FUNNEL_OBSERVED_ENABLED`. All are staging-only.
- Email variables: `GROWTH_FUNNEL_EMAIL_ENABLED`, dedicated domain-scoped `GROWTH_FUNNEL_RESEND_KEY`, `GROWTH_FUNNEL_UNSUBSCRIBE_TOKEN`. Email stays disabled until its exact sender domain and credential are verified.

## Privacy, approval and delivery

Website tracking requires the existing analytics consent. No email address, caller number, password, IP address, referrer or page query is exported. A signed short-lived token carries a random journey, trusted country classification and expiry in the signup URL fragment. Signup events are emitted inside the successful native database transaction; validation failures contain no entered field values. Unsigned, oversized, expired or conflicting events fail closed.

The owner dashboard exposes aggregate staging counts and alert status, not raw journey data. Human publishing approval remains required; publishing stays disabled and recurring outreach paused.

Email goes only to `info@ebenova.net`, from `signin@ebenova.net`, with an explicit staging subject and no customer details. Four lifetime provider attempts are reserved durably before sending. Exact event retries produce one alert. Unknown provider outcomes are held for investigation rather than resent. A provider acceptance ID alone is not proof of inbox delivery. The email stop link requires owner authentication and CSRF validation; intake can continue with email paused.

## Validation and limitations

Node 22 full suites: Insights 1,263 passed / 1 existing skip; Front Desk 1,516 passed / 11 existing skips. Website capture/browser/contact regressions: 16 passed. A cross-repository rehearsal exercised the real Worker handler, native PostgreSQL-compatible signup transaction/outbox and signed receiver with a simulated email transport. Actual hosted and inbox checks require configuration receipts recorded separately; these local tests do not establish delivery.

The source composition intentionally accepts only fictional allowlisted accounts and has no payment, phone or AI provider credentials. Its PGlite database is ephemeral on the existing volume-free QA service. This is not production restart recovery. Website D1 delivery has a bounded lease and attempts; failed rows need explicit retry/reconciliation. The receiver uses its existing persistent volume and integrity-checked serialized ledger, not a multi-replica database. Limits are 100 website rows and 200 receiver receipts. Promotion requires durable source storage, retention/reconciliation and production-specific authorization.

## Rollback

First disable website capture, source delivery and receiver email. Preserve outboxes and receiver ledger for reconciliation; do not erase or reset attempt budgets. Then restore the prior pinned source commits and the previous preview Worker version. Insights prior commit: `38017a3f116feebe62805e15e93a561c42be66ad`; source prior commit: `094fad87b1e239a33e4eddf39bfd7d0bbaacf60b`, start command `node tests/helpers/usSmsDeliveryStagingHost.cjs`. Production Insights remains pinned to `8bed5e61b3302c0b4ad9fa404279bdef6e714e3a`. Never merge the stacked staging branch into main as a production release.
