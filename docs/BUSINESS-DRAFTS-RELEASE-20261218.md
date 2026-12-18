# Business drafts staging completion — December 18

The existing two-business staging subsystem now keeps exact command identities through lost save acknowledgments, serializes duplicate submissions, clears private screen state on session expiry/logout, prevents stale bootstrap responses from cancelling a new sign-in, and reopens an existing saved draft. Explicit sample import still requires acknowledgment. Browser storage failure no longer blocks a sample save in the current tab. Private saved captions are not cached in browser storage. Unsaved edits warn before navigation and are reset on review changes.

No business-store schema, dependency, credential, source collector, Redis key or production entry point changes. Only synthetic test mailboxes are used. Real sign-in email and funnel alert email remain off; no provider mail is sent. Human approval required, publishing disabled, recurring outreach paused. Existing campaign packs/budgets remain separate.

Hosted testing additionally found same-tab sign-in links were not consumed after hash-only navigation. The final revision listens for changed fragments, removes the token from browser history, and clears any previous workspace before showing the new sign-in. The child business middleware is also path scoped, preserving existing owner-route body limits and signed source parsing.

## Evidence

Baseline supported Node22 suite: 1,270 passed, one existing skip. Revised staging suite: 1,274 passed, zero failures/cancellations, one existing skip. Focused business/auth suite: 23 passed. Actual staging entry-point rehearsal passed two independent synthetic sign-ins, cross-workspace denial, exact sample deduplication, unchanged original packs, signed encrypted backup download and separate CLI restore. Recovery retains exact drafts and ownership, with no restored sessions or tokens.

New UI tests execute the actual script against real HTTP/storage. They cover a lost acknowledgment after both new-draft and edit commits, exactly one draft/version increment on retry, expired-session screen clearing, reopening a saved draft after fresh sign-in, no other business data, blocked browser storage, double-submit serialization and navigation warnings.

Hosted desktop/mobile checks and exact deployment evidence are recorded separately. Do not substitute local HTTP tests for a completed authenticated hosted-browser walkthrough. The protected staging owner session has expired; a private sign-in is required to view the synthetic mailbox in the hosted browser. The real sign-in adapter remains disabled, so these tests do not establish real mailbox deliverability.

## Staging rollout

Deploy only project e66d82fa-8946-4b97-9b4d-cedfbb15a0d3 / environment 5b93b0c9-1fc2-4d7a-8118-9b1e9b9b65f6 / service 86cdcba0-86c6-45d1-9f8d-82c34d97350c. Keep volume 271215a9-3394-43c9-99c0-2e6f66187a0f, /data, one replica, sleep enabled and existing origin/build/start settings. Set only GROWTH_BUSINESS_REAL_SIGNIN_ENABLED=false and GROWTH_FUNNEL_EMAIL_ENABLED=false alongside the exact new source pin. No enrollment expansion or new provider key.

Rollback only the staging source to fdd2b04155d76a095513e1f5f28a74b1f25ecf44. Preserve all ledgers, identity witnesses, email budgets, media and backup configuration. Do not overwrite a store with an older archive or remove a lock while a writer may exist. Current changes are UI-only and can read the existing ledger in either direction.

## Production boundary

Never deploy this entire stacked staging branch to ebenova.org: it includes synthetic rehearsal routes and a protected test mailbox. Production currently runs approved efc8cad. Prepare a separate candidate based on that exact deployed line, selecting only business modules/assets, a default-off production composition, explicit production storage/backup scope and isolated recovery tests. No real enrollment, auth-email transport, sending key or public signup is authorized by this staging preparation.

Keeping email off also keeps email-based real business sign-in closed. Activation requires a separate explicit decision about transactional sign-in delivery and the first enrolled owner; do not use the synthetic mailbox as proof of customer email ownership. Privacy/retention/deletion policy, production backup readback/coverage and actual isolated restore must pass before real customer data is accepted. Team invites, multiple owners, automated publishing and acquisition emails are outside this release.
