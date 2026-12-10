# Conservative receipt review implementation plan

> Execute inline with executing-plans and TDD; independent final review before release.

Goal: close the reviewed unmatched Hostinger receipt INBOX:4629 by retaining an ambiguous stop for the affected, previously contacted business. No sending, publishing, new credential, suppression removal or inferred consent.

Evidence: metadata and complete returned-mail text read directly from Hostinger on December 10; Sent UID600 confirms the same business recipient. The notice reports 550 mailbox unavailable with a provider IP explanation. No original message ID is present, so do not declare a proven invalid mailbox or fabricate exact provider correlation.

Design: add an owner-authorized `review_stop` command binding source, receipt ID/hash, existing outbound ID, recipient, evidence and expected ledger revision. Under the journal lock, require healthy backup, filesystem durability, no recovery hold and an unresolved exact receipt. Commit one existing-format `stop` event, reason `ambiguous`, with reserved ID `review-stop-v1:<payloadHash>:<outboundId>`. The reducer verifies unique receipt/outbound binding and closes only that receipt review. Original receipt and other rules/reviews remain. Exact retries return without appending; conflicting/stale/unauthorized requests fail.

Compatibility: initial scope/hash/schema and stored stop field shape remain unchanged. Older code can replay the new stop and keeps the global review held; no unsafe release on rollback. No journal files are edited or deleted. No new package or HTTP route.

Tasks:
- [ ] Baseline tests, then failing domain tests for exact resolution, restart, retry, conflicts, bad hash/recipient/source, stale revision, other reviews, backup/recovery/durability and legacy stop shape.
- [ ] Implement only workflow command/reducer. Full suite, focused review and separate restore rehearsal.
- [ ] Deploy tested source-only change to isolated staging, exercise synthetic receipt and verify backup/restore; preserve Growth data.
- [ ] Release to existing Insights, record one reviewed ambiguous stop at revision48 only if live evidence/head still matches. Verify retries, preserved rules/receipt, backup freshness and signed status: affected business suppressed, other two contacted. Keep outreach paused.

Rollback: previous binary accepts the existing-format stop but keeps the review unresolved. Prefer forward correction or disabled readiness; never remove the stop or rewrite history to obtain a green check.
