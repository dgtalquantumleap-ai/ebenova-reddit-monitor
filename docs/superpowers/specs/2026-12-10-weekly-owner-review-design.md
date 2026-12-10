# Weekly owner review — staging design

Status: implementation design approved December 10, 2026. Implementation remains scoped to isolated staging.

## Intent

Reduce the founder's acquisition workload by bringing the existing Growth Desk into one short review: up to three suitable prospects and up to two useful posts. Help Ebenova acquire a paying Front Desk customer, without claiming that research, posts or drafts have already produced one.

## Approach

Extend the existing protected `/growth` experience using its current Node/Express and plain HTML/CSS/JavaScript stack. This is the architect's implementation choice. Keep the existing research, draft packs, scheduling rehearsal and results views available under secondary sections.

Considered alternatives: a separate product/dashboard would duplicate login, storage and operating costs; a cosmetic rename of the existing three content angles would incorrectly present educational research as named buyers. Neither fits the approved combined prospect-and-content review.

## Screen

Your week
  Prospects to review: up to 3
  Posts to review: up to 2
  Confirmed outcomes: replies → demos → signups → first payments

Prospect card
  Business and service area
  Why this business may fit — a hypothesis, never invented buying intent
  Source link and checked date
  Contact status: new / draft ready / already contacted / replied / declined / held
  Personalized draft with sender identification and opt-out footer
  Review or dismiss — no send button connected to a transport

Post card
  Topic and why it matters
  Exact caption, existing branded visual preview and alt text
  Source and limitations
  Draft / reviewed / rejected; publication remains disabled

No placeholder prospects to fill an empty week. Show fewer cards when evidence is missing. Already-contacted businesses belong in a separate follow-up view; they must not be offered as unsent prospects.

## Boundaries and data

- Add a small versioned, additive owner-review projection and prospect records, rather than loosening the existing EvidenceSchema. That schema intentionally excludes private/contact details and only accepts specific approved source types; published business-contact records need a separate validated boundary.
- Staging prospect fixtures use clearly labelled synthetic businesses. The three December 9 sent prospects may be used as read-only operational examples only if distinctly marked already contacted, never as new send candidates. Do not import private mailbox bodies or existing client records.
- Every prospect has a stable ID, business name, market, public source URL, observation timestamp, fit rationale and contact/review status. Draft contact fields are limited to verified public business contacts with provenance. Unconfirmed details remain unknown.
- Contact status must come from explicit recorded evidence; a draft review cannot mark a message sent, and an AI score cannot establish permission to contact.
- Reuse existing draft packs for the two post cards without changing their stored captions, approval statuses or seven-post archive. Do not modify pack cardinality: the current three-channel pack remains intact behind the compact view.
- Select cards deterministically with stable ordering. Stale/unsupported/held/declined/suppressed entries are excluded from actionable prospect cards. Unknown suppression readiness means held, not cleared. No manual UI action may remove a stop.
- Reuse existing owner authentication and CSRF protection. No public prospect API, new credentials, schema migration in Redis or cross-workspace access.
- Present only existing scoped verified signup/payment results. Replies and demos need explicit owner-recorded evidence; otherwise show 'not recorded', not zero or inferred conversions. Do not claim marketing attribution without a reliable campaign link.

## Safety and spending

Human approval required. Live publishing and sending remain disconnected; recurring outreach remains paused. No Meta connection, customer message, provider AI request, number purchase, subscription or new hosted service is authorized by this design. Preserve existing monitors, seven drafts, Nigerian Page, clients, bookings, demo routing, receipt-only intake and backups.

Reuse the current isolated staging service after implementation checks; do not merge to main or deploy to production. If hosted staging deployment would require a new public domain/access grant, prepare the exact request separately. Local preview remains available without that grant.

## Acceptance checks

1. At most three actionable prospects and two post cards; stable ordering and honest empty states.
2. Fixtures labelled synthetic; no invented business contacts, buying intent or results.
3. Already-contacted, declined, held, stale and suppressed records never appear as new invitations.
4. Owner-only access; unauthorized reads and CSRF-free mutations refused; tenant/workspace scope retained.
5. Reviews and dismissals are version checked, auditable and persist after reopening; repeated submissions do not create duplicate records.
6. Original seven posts, approval states, pack format and existing monitor data remain unchanged.
7. Simulated/provider adapters prove no email, posting, purchase or AI-spend calls occur from the new view.
8. Native viewport and phone-sized browser checks verify clear source/status labels, usable review actions and no clipped controls.
9. Existing regression tests pass; staging health and recovery of the additive review data are checked before any completion claim.

## Release and rollback

Implement behind a default-off weekly-review feature flag in isolated staging. Existing Growth Desk is the fallback. Turning off the feature restores the old view while preserving review/prospect records. Never delete evidence, overwrite the live acquisition ledger or undo suppressions to roll back the UI.

## Limitations

This release is an approval queue, not autonomous customer acquisition. Discovery remains limited to permitted, verifiable sources; no Reddit access approval is implied. Live publishing, sending, automatic website ingestion and verified campaign-to-revenue attribution are separate work. No promise of new customers or social-platform promotion is made.
