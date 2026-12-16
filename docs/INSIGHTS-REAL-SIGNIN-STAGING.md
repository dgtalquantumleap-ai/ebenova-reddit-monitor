# Internal real sign-in email — staging only

Scope: finish real sign-in transport for an internal test at info@ebenova.net on the existing isolated Insights Growth Staging service. Public customer enrollment remains closed; only this approved internal recipient and the two existing synthetic mailboxes are permitted. Existing clients, production, human approval, disabled publishing and paused outreach are unchanged.

## Prepared connection
- Existing Ebenova Resend account; verify ebenova.net sending domain in its dashboard before connection.
- New dedicated key: Insights staging sign-in, Sending access only, domain restricted to ebenova.net. Store only as GROWTH_BUSINESS_RESEND_KEY on Insights Growth Staging, never on production or in source. Browser policy requires confirmation at final credential creation/access grant. Resend is currently signed out, so no key has been created or copied.
- Sender: Ebenova Insights Staging <signin@ebenova.net>. Recipient fixed in code to info@ebenova.net. No customer list, CC/BCC, marketing copy, attachments or custom links. No account upgrade or purchase.
- GROWTH_BUSINESS_REAL_SIGNIN_ENABLED must stay absent/false until this private connection is complete. If true without a valid dedicated key/exact staging origin, startup fails closed. It does not enable publication or outreach.

## Adapter and test limits
lib/business/email-delivery.js calls only POST https://api.resend.com/emails, disallows redirects, bounds request time to eight seconds and uses a per-link provider idempotency key. A separate atomic, checksummed identity-witnessed ledger reserves each attempt before sending. Four lifetime attempts only, including failures/uncertain outcomes; no automatic retries. The cap survives restarts. Provider acceptance is not inbox delivery. Failed/uncertain sends cannot grant login; the challenge is removed. No raw key or token is written in the delivery ledger. Only the existing protected encrypted backup sees its metadata; tokens stay out of snapshots.

The provider key's sending/domain scope cannot itself restrict the recipient or total send count; application guards enforce those limits. A host attacker able to modify code/ledger is outside this rehearsal's protection. Existing memory-based auth rate limits still apply; this new global real-send cap is durable.

## Signup and sample handoff
Ten-minute, single-use links are still bound to the initiating browser's intent cookie; thirty-minute sessions and same-origin/CSRF authorization stay intact. The requested sample can travel in the in-memory challenge, without being included in email/provider payloads. After verified sign-in, the exact sample is returned only to that session, so opening the email in another tab does not lose it. It remains unverified and requires an acknowledged Save sample as draft action. Duplicate imports still return one saved draft; editing reviewed content resets review.

Real tokens are never placed in the synthetic operator mailbox. Real mode changes the sign-in instructions; requests are disabled while pending to avoid duplicate emails. The private owner/synthetic paths remain available for regression tests.

## Validation and remaining live checks
Automated tests use a fake provider boundary and actual HTTP/session/storage/UI code. Cover strict sender/recipient/link shapes, no-provider disabled mode, missing config, durable cap and uncertain-response hold across restarts, browser-bound real-recipient verification, cross-tab sample retention, signup/workspace creation and one saved sample. Actual staging entry-point synthetic backup/recovery rehearsal also passes with real sends disabled.

After private provider connection: request one link from the hosted sample/business flow, confirm inbox receipt through the connected info mailbox, finish sign-in in the initiating Chrome profile, create a clearly labelled internal test workspace, save the exact sample once, reload and reopen it. Check a second sign-in if needed within the four-attempt cap. Record provider acceptance and mailbox receipt separately. Do not claim completion until that live flow passes. No live send or provider verification has happened yet.

## Recovery and rollback
Existing encrypted snapshots include businessSignInDelivery metadata when enabled, with no credential/token. Business-store restore does not automatically restore or reopen mail delivery; leave the real-sign-in switch off until the separate budget is reconciled. A missing budget with an existing witness fails closed. Preserve this ledger during rollback; do not reset it to regain sends.

Rollback source only to staging/insights-business-workspaces-20261216 at bce1bbe487d5d6b9efc3af114c84484b177d8cc1. Keep business data/volume; disable the real-sign-in flag before rolling back. The old code has no real email sender. Revoke only the dedicated staging key if separately authorized; existing provider keys remain unchanged.

Provider references: https://resend.com/docs/api-reference/emails/send-email and https://resend.com/docs/dashboard/api-keys/introduction.
