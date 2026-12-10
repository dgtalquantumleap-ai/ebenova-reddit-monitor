# Finish weekly real-prospect intake

Approved goal: complete the remaining staging intake/readiness work from the weekly-review design. Human approval, no sending/publishing, paused recurring outreach, unchanged production/clients/bookings/demo remain binding.

Approach: an owner-session/CSRF-protected public-business intake form, not an autonomous collector. Derive stable identity server-side, require source/contact provenance and disallow caller-supplied sent/clear/consent fields. Keep unknown and suppressed entries visible as held. Preserve contacted businesses as historical follow-ups; do not turn them into new invitations.

Readiness connection: fixed HTTPS source URL https://ebenova.org/integrations/acquisition/readiness. A new dedicated 64-hex signing secret and exact email allowlist are required on source and destination before activation. Source returns only clear/suppressed/contacted/unknown and revision/check time for the requested allowed business email. No mailbox bodies, customer data, private keys or writes. HMAC binds request, recipient, response and time; strict bounded transport, timeout, no redirects. Missing/unhealthy/stale/unauthenticated results remain unknown. Lookup occurs only on owner requests; no polling.

The source adapter will be built and tested DISCONNECTED. Creating/storing the dedicated secret and deploying the source route to production require a separate exact approval: production is currently excluded. No existing provider/archive/password credential may be repurposed. Do all code/tests/release preparation before that approval request.

Tasks:
1. Test signed read-only source/client with synthetic canonical ledger. Implement lib/growth/weekly-readiness.js and tests. Validate authentication, allowlist, response binding, expiry, source failure and bounded transport. No source route mounted in production.
2. Test/implement weeklyReview.intake and projection of held/contacted records, immutable source-bound identities and no synthetic/new-status overrides. Add protected POST intake route only when weekly feature is enabled. Keep existing data/audit compatible.
3. Add accessible manual intake form, held reasons and current contact-status display in weekly UI; preserve unsaved post/prospect work across refresh/retry. No send or permission-grant control. Default-off real-intake flag.
4. Run full tests, independent focused review, local browser checks and hosted staging checks. Import only the three already-approved/public contacted businesses as sent history using previously verified Sent IDs; never as new prospects. Preserve original eleven packs/seven posts and suppression records.
5. Prepare exact source connection/secret grant for approval. No production deployment or new credential before approval; real readiness remains unknown until that gate.

Review focus: public emails are not blanket consent; a review isn't permission; mutable source findings cannot reopen opt-outs; repeat intake cannot duplicate businesses; held/sent states stay distinct; source and transport failures cannot become clear; recovered data retains original status.
