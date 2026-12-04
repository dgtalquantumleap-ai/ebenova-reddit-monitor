# Ebenova / Emmanuel outcome tracking rehearsal

This internal staging pilot correlates an approved campaign snapshot with synthetic business events. It does not connect to live Front Desk, Stripe, Twilio, calendars or client systems. Human approval remains required and publishing stays disabled. Existing Emmanuel, Grace, Alex, client bookings and production are unchanged.

## Operator flow

Open **From campaign to outcome** in the staging Growth Desk. Select one of the three exact Ebenova draft snapshots approved in the December3 approval record, acknowledge synthetic-only scope and prepare a campaign. The reference is an internal correlation identifier; no URL is changed or distributed. Review the frozen draft snapshot, explicitly acknowledge synthetic events, then run the journey. Replay uses the saved event identities and timestamps; it must not add logical outcomes or amounts. Synthetic amounts are labelled fixture values, not actual revenue.

The rehearsal includes separate observations for interest, enquiry, demo request, signup, successful payment, receptionist activation, confirmed appointment and completed work. Out-of-order input is supported: a payment event does not fabricate an earlier signup or a later activation. Stages count distinct synthetic journeys; gross payment sums use unique logical payment records and separate CAD/USD minor units. Fees, taxes, refunds and causal marketing attribution are not modeled. Real-result fields remain null/not_connected, not zero and not verified based on fixtures or operator statements.

## Event contract, version1

```json
{
  "schema": 1,
  "eventId": "syn-delivery-001",
  "campaignId": "<UUID from prepared campaign>",
  "journeyId": "syn-journey-001",
  "subjectId": "syn-invoice-001",
  "type": "payment_succeeded",
  "occurredAt": "2026-12-04T02:00:00.000Z",
  "amountMinor": 39900,
  "currency": "CAD"
}
```

The example is explicitly synthetic; its UTC timestamp corresponds to December3 in Alberta. Actual fixture timestamps must be after campaign creation and no more than60seconds in the future at receipt. Types: interest_reported, enquiry_received, demo_requested, signup_created, payment_succeeded, activation_completed, appointment_confirmed, work_completed. Only payments accept amountMinor/currency; both are mandatory, positive integer minor units, CAD/USD. IDs and timestamps are required. No free-text lead payload, contact information, arbitrary tenant, URL, provider key or caller-supplied verified/source field is accepted.

Authenticated `POST /api/growth/tracking/create` prepares an exact-approved Ebenova snapshot; `POST .../fixture` admits strict synthetic events, and `POST .../rehearse` generates the fixed rehearsal. Existing internal workspace authorization, session, origin and CSRF controls apply. `GET .../state` and the main state projection expose summaries and campaign snapshots, not raw event/alias ledgers. This composition is injected only into staging. There is no live webhook, outbound action or production collector.

## Integrity, deduplication and recovery

Campaign request IDs bind the exact selected source hash. Profile edits block new campaigns under stale approval; existing historical snapshots remain unchanged. Ten campaigns maximum. Every delivery eventId remains reserved: canonical receipts hold original payloads and alternate IDs for the same type/subject receive audited aliases. Conflicting payloads, reassigned subjects and moving a journey between campaigns reject. Five hundred total canonical receipts plus aliases; exact retries continue to reuse their records. The timestamp of a logical record never changes on retry.

The optional ledger uses strict canonical shapes and complete audit hashes for campaigns, receipts and delivery aliases. Missing or inconsistent state fails closed on restart. Single-writer atomic storage serializes concurrent operations; it is not a distributed database or independent tamper-proof audit service. Existing encrypted backups include this state. Separate local encrypted recovery/decrypt/reopen and replay must retain counts and exact bindings. Do not clear the volume, reset quotas or edit audit data to bypass an error.

## Validation and rollback

Native tests cover exact approval binding, wrong actors/profiles, delivery and logical-record concurrency, conflicting IDs/correlations, stale approvals, out-of-order events, currency and timestamp gates, malformed/extra fields, restart corruption and encrypted recovery. Browser rehearsal covers campaign creation, eight-stage run, replay and reload; all stages remain synthetic and real tracking stays disconnected. Phone390×844 content375px, no horizontal overflow. No provider request or actual payment, number, message or booking was created.

Release suite:1,091passed, one pre-existing skip. Independent review found alternate delivery IDs were not reserved after logical-record deduplication; a failing restart/rebinding regression reproduced it, then bounded audited aliases fixed it. No remaining critical/important finding. Deferred minor hardening: ledger/command shapes are strict, but tracking audit matching tolerates unexpected extra audit fields; required identifiers, timestamps, hashes and counts must still match. Those extras are not used for totals, authorization or verified status. Tighten per-type audit schemas in a later compatibility-reviewed change.

Staging-only rollback: restore source pin b41f7900fb576f395cc66c2b3e77258703dba039 and the profile release build-test command (without growth-outcome-tracking.test.js), retaining the volume and all previous records. That release ignores the new optional tracking ledger. Do not merge this stacked preparation into production incidentally. The original seven posts, all eleven saved packs, three profiles/nine proposals, budgets, approvals and earlier buyer rehearsal must match before/after deployment.

Hosted release: draft PR106, exact commit18cbbc9186c5a4551db9cacb9d5214d17eb4d251 deployed successfully to isolated Growth staging as6d77dc53-1ef1-4b2b-904f-5ebd0387bb67. The protected rehearsal created campaign316a5966-0f7b-4ee1-8f51-24e0788681cb, admitted8 synthetic stages and replayed identically without duplicates. All prior11 packs/original7 editorial posts,3 profiles/9 proposals, buyer rehearsal and prior ledgers matched the predeployment capture; only tracking ledger/audit additions occurred. Live endpoints were absent; anonymous reads rejected. Provider calls0, publishingfalse, realResultsConnectedfalse. Production remained2dfa4a47-4290-47b9-9fe3-2f08db56f0bb at01e74c8. Private local tracking-hosted-result.json records the final checks. Test times use UTC; user-facing release date is December3 in Alberta. No PR was merged to main.

## Remaining live connection

This pilot proves mechanics, not actual customer acquisition or payment attribution. A live slice must enroll only the internal Ebenova workspace, establish an explicit campaign/journey handoff with permission, then use authenticated, signed producer events and a durable outbox. Tenant mapping and source-of-truth checks are required: enquiry evidence from Front Desk/provider records, signup from the account database, cleared payment from authoritative Stripe state, activation from the application and exactly-one-number readiness, bookings/work from their authoritative business systems. User/LLM assertions cannot set verified outcomes. Reconciliation must handle uncertain/out-of-order delivery and retries without polling by Codex or creating another booking/charge. No emitter, live credential or customer-data sharing was enabled by this staging release.
