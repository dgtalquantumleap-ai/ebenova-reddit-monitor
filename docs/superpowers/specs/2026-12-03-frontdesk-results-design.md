# Front Desk result connection

Continue the user-authorized internal Ebenova pilot. Production remains unchanged.

## Approach
Use a minimal signed source event, produced after authoritative Front Desk checks, rather than send account-wide Stripe events or accept operator assertions of payment. Separate this ledger from synthetic campaign rehearsals. No new dependencies or provider keys are needed for local tests.

First deliverable: sandbox-only signed receiver, durable deduplication, allowlisted workspace, environment binding, event-time checks and a source adapter exercised against the actual `paidCheckout` interface. The receiver defaults off. Live enabling and production producer wiring are a separate reviewed release, with a dedicated credential and verified workspace mapping. Do not label sandbox results real or claim an implemented durable producer outbox.

## Contract
Version 1 events have a deterministic event ID, one opaque source workspace ID, type `checkout_paid`, opaque checkout reference, environment `sandbox`, occurrence time. They contain no names, email, phone, transcripts, customer IDs or claimed revenue. Current Front Desk `paidCheckout` verifies payment but returns no amount/currency; do not fabricate revenue from the plan price. Stable event identity derives from workspace + checkout. A signed payload authenticates its producer; trust still depends on that producer independently retrieving and verifying Stripe state.

## Boundaries
An exact allowed workspace is configured on both ends. Receiver accepts only HMAC-SHA256 signatures over route + timestamp + exact bytes within five minutes, rejects oversized bodies and altered payloads, and counts repeated delivery once. Matching event IDs with differing content fail. No arbitrary campaign assignment: the initial projection is explicitly unattributed, with live results still disconnected.

Store only canonical validated sandbox events and matching hash audit entries. Restart validates both. UI/state API expose aggregate counts, not raw source identifiers. The existing synthetic ledger, drafts, monitors, budgets and production runtime composition remain unchanged. Single replica/single writer remains a deployment requirement.

## Limitations / next release gate
No real event export, revenue reconciliation, automatic producer retry/outbox, signup attribution, FieldOps business-5 event adapter, or live credential grant in this change. Exact internal Canada workspace mapping still requires a read-only source check. Before live enablement: durable post-commit producer outbox, signed transport retries, authoritative payment/reversal handling and campaign correlation, explicit approval for the precise production commit and new credential. Existing customer and demo routing is excluded.
