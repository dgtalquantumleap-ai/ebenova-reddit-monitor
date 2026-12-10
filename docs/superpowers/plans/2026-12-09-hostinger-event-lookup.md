# Hostinger event lookup implementation plan

**Goal:** Resolve the captured `message.received` event to one verified INBOX message in an isolated staging rehearsal, with sending disabled.

**Architecture:** Treat `data.messageId` as an untrusted lookup hint. Fixed mailbox configuration selects the resource and INBOX. Search the Message-ID header (provider substring search), require a complete, unique exact match, then retrieve metadata and verify UID/path/Message-ID. Carry the expected ID through the subsequent canonical reader to catch identity changes. Authenticate notifications before any provider lookup. Ignore event preview, sender, locator overrides and claimed DSN trust.

**Tech stack:** Existing Node 22.23.4, Express, Zod, node:test; no new packages or credentials.

**Scope:** User authorized mapping and staging tests on December 9. Captured shape and separate read-only provider search/get proof are evidence, not a real opt-out. No live source activation, hook change, mail, client change, history reconciliation or production deployment. Recurring outreach remains PAUSED.

## Task 1 — Exact identity lookup and closed ingress

- [x] Write failing tests for native authenticated event → search → canonical read → one suppression through replay, with synthetic recipient/body only.
- [x] Exercise missing/invalid IDs, unauthenticated notification (zero provider reads), substring/duplicate/multiple-page matches, malformed responses, timeouts, redirects, cross-mailbox/folder/UID overrides, and metadata changes between lookup and final read.
- [x] Implement `createHostingerEventLookup({resourceId,mailbox,token,fetcher})` with fixed official URLs, bounded JSON and a shared cancellation signal; search is the documented read-only POST operation, not a mail send.
- [x] Add optional `resolveLocator` to the authenticated mailbox adapter/ingress. Existing canonical contract remains unchanged; native contract is separately opt-in and off in production.
- [x] Carry `expectedMessageId` into the canonical reader; check again before body retrieval and state ingestion.
- [x] Run focused tests and full suite. No provider writes or real email calls in tests.

## Task 2 — Evidence and staging handover

- [x] Record sanitized real provider search/get results, without customer values or message contents.
- [x] Rehearse actual local HTTP ingress with a synthetic Hostinger service, durable temporary ledger, retries and restart; sending remains false.
- [x] Update runbook: captured test shape is not proof of every real event; coarse Hostinger mail credential is not documented read-only, and no new token is installed.
- [x] Review diff, run full checks, and record limits. Hosted credential/relay connection and production rollout remain separate approvals.

## Review focus

Untrusted mailbox/URL/UID overrides must never select a different resource. Search pagination must never silently choose the first candidate. Exact Message-ID comparison is case-sensitive. A known UID changing identity must stop before its text is fetched. Missing credentials, failures and retries must keep sending disabled and must not acknowledge an uncommitted receipt.

## Execution record

Existing linked staging worktree confirmed; new branch `feat/hostinger-event-lookup-20261209`, base `4077f54`. Initial sandbox suite hit loopback EACCES; unchanged suite rerun with localhost access. Open draft PRs 100,104–108 are unrelated and will not be merged. Real provider metadata search and GET matched one existing message; no body fetched or mail changed.

All implementation/rehearsal steps completed in the local isolated staging checkout. The baseline was 1,130 passing, one existing skip. Initial native tests failed because lookup was absent; native runtime test then failed 404 before wiring. All 27 focused tests pass, including real local HTTP ingress, unauthenticated zero reads, retry/restart deduplication, and closed 503 responses for ambiguous identity.

Independent review found two Important defects. Both reproduced RED: replacement during body fetch was accepted, and legacy/native replay conflicted. GREEN fixes recheck canonical metadata after text retrieval and exclude the verification-only Message-ID from evidence hashing, preserving legacy hashes in both directions across reopening. No second review was substituted for regression tests.

Provider proof is sanitized in `work/insights-frontdesk-trial/connection-preparation-20261209/mapping-provider-proof.json` outside the repository. The implemented mapper was executed against identity-only responses captured from separate real read-only search/get calls. This is not a captured real-event-to-body end-to-end claim. No real token was copied into any service; synthetic transport and temporary ledger only. No deployed switches, hook status or existing client data changed.

Deferred minor: the pre-existing bounded response reader throws immediately on unsuccessful provider HTTP status without explicitly cancelling the response body. This is transport resource cleanup debt; errors fail closed, no evidence is ingested, and no email is sent. Address with a dedicated transport cleanup regression before sustained live traffic.

Resolved in the subsequent mailbox-relay-preparation change: unsuccessful responses explicitly cancel unread bodies; RED/GREEN regressions verify cleanup and sanitized errors even when cancellation fails.

Final regression evidence: Node22.23.4, 1,145 total / 1,144 passed / 0 failed / 1 existing skip. Whitespace checks passed. No hosted staging deployment, mailbox credential grant or production release performed.
