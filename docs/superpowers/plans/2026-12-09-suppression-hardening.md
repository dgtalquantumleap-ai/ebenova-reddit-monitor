# Suppression adapter and recovery hardening plan
> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans.

**Goal:** Build and verify production-style ingestion, durable recovery and manual eligibility in isolated staging, with no sending.
**Architecture:** Separate event journal and domain reducer; official Resend verifier; authenticated Hostinger metadata reader; owner-only closed-mode API. Keep the old simulator and original Growth state intact.
**Tech stack:** Node22-compatible ESM, existing Express/Zod, built-in crypto/fs; official Svix package only after explicit package approval.
**Spec:** EMAIL-SUPPRESSION-PRODUCTION-ROLLOUT-APPROVAL-2026-12-09.md in the adjacent insights-frontdesk-trial work directory.

## Boundaries
- No live webhook/credential/provider connection or production deployment.
- No existing clients, drafts, Redis keys or email settings changed.
- Closed mode only, no sending transport; recurring acquisition remains PAUSED.
- Rehearsal inputs synthetic; library contracts can validate standard real-address formats without contacting them.
- Preserve current hosted pilot features. Production transfer later carries only this feature patch.

## Tasks and acceptance
- [ ] Baseline/branch: existing linked worktree; fresh feat/email-suppression-hardening-20261209 from hosted16512ad.
- [ ] tests + lib/email-suppression/domain.js: owner-bound approvals/contact basis/outbound correlation/rules; wrong principal and recipient denied; never caller-provided approved boolean.
- [ ] tests + lib/email-suppression/store.js: exclusive lock, synced hash-chain journal/head/initialized marker; partial commit/missing data/disk-full failure closes eligibility; native process contention test and Linux directory fsync proof.
- [ ] tests + lib/email-suppression/adapters.js: official raw Svix verification, sender/recipient/id correlation, no unrelated-data retention; Hostinger authenticated metadata and bounded trusted read, forged/unmatched DSNs and replies held/rejected.
- [ ] tests + lib/email-suppression/recovery.js: separate encrypted archive, readback/failure/missed status, restore into a new directory with mandatory reconciliation hold; no silent opt-out loss or real storage mutation.
- [ ] tests + lib/email-suppression/workflow.js: durable replay-safe evidence application; meaningful owner-managed contact basis/approval, paused closed manual preflight; review without unsafe automatic release.
- [ ] scripts/check-outreach-eligibility.js: read/deny only, no mail SDK or send call. Fail nonzero while paused/closed and on bad state; exact-content binding.
- [ ] protected staging API/entry-point integration and synthetic actual-boot rehearsal. Keep all provider callbacks disconnected.
- [ ] full suite, independent read-only review, isolated hosted build/rehearsal after checks, operational completion/production-gate report.

## Review focus
Signed-event authenticity is not message ownership; unknown DSNs cannot become consent.
Acknowledged journal entries and latest head must agree; no empty-ledger recovery.
Backup restore preserves blocks and dedup ids but cannot auto-clear the recovery hold.
Queue approvals are scoped to exact recipient/sender/channel/content and actual owner.
Every result explicitly says sendingEnabled=false. A CLI preflight cannot intercept an arbitrary direct mail-connector call.

## Ledger
Prior baseline1120 tests:1119pass/1skip. Fresh baseline pending at plan creation.
Svix2.11.2 package approval requested asynchronously; no install before response.

## Execution evidence (2026-12-09)
Fresh baseline: 1120 tests,1119 pass,0 fail,1 pre-existing skip.
Interface preflight: workflow consumes journal reducer/validate; recovery consumes journal export/replay and creates new marked directory; adapters consume outbound identity and trusted provider verification; staging server maps its authenticated synthetic owner, never request-supplied authority. No interface conflicts.
User approved Svix 2.11.2 and standardwebhooks dependency; installed only after approval. Temporary manual verifier replaced by official SDK before release. No extra package added.
Domain, adapter, raw HTTP, journal fault/native-process, official signature, encrypted recovery and manual CLI tests ran RED before implementation and GREEN afterward. Original baseline full suite after initial implementation:1138 tests,1137 pass,0 fail,1 skip; final checks pending.
Production integration, provider/storage credentials, monitor delivery and production dependency fixes remain explicitly outside this staging deployment. Runbook identifies gates rather than claiming operational connections.
Targeted tests:23/23 passed; full Node22 suite:1143 tests,1142 pass,0 fail,1 pre-existing skip. Added bounded backup-storage timeout regression subsequently RED→GREEN (3 recovery tests passed); final full rerun required after review.
Actual entrypoint rehearsal passed with SDK-signed fixture, duplicate receipt exactly once, manual checks closed, original Growth state byte-identical and zero emails. Windows reports directorySynced=false and now denies eligibility; hosted Linux proof still pending.
Dependency delta exactly svix2.11.2 + locked standardwebhooks1.4.2. Existing lock entries restored unchanged after npm's metadata-only libc rewriting. Audit: no advisory on either added package; inherited31 advisories block a future production release, not claimed fixed.

## Review outcome and fix evidence
One independent read-only review (suppression_hardening_final_review), no critical findings. Seven Important findings fixed in one pass: missing-ledger reprovisioning (sibling fsynced witness + explicit first provisioning/open-existing); unrelated Growth boot isolation (broken-ledger actual boot rehearsal); nullable unmatched correlation; unthreaded known-recipient opt-out; source-less team suppression quarantine; pre-ack journal ceiling; bounded fail-closed backup status lifecycle with fresh-run requirement after restart. Regression failures were observed before the corresponding fixes. The empty-restore marker durability finding was treated as an additional recovery safety issue and moved through the journal's atomic parent-synced writer, verified by empty-restore/reopen and sync-capability tests.
Final review: minor (deferred): suppression error responses do not all repeat sendingEnabled:false; they return denial/error status and no send capability. Success responses and all manual CLI decisions explicitly remain closed. Deferred to the production API contract pass.
Declined to judge: none. No findings ruled away. No second reviewer dispatched.
Post-fix targeted Node22 tests:31/31 pass. Both actual entrypoint rehearsals passed (normal SDK-signed dedup/hold and broken-ledger503 with existing Growth readable); full-suite final rerun/hosted proof pending.
Final post-review suite via credential-sanitizing Node22 launcher:1152 tests,1151 pass,0 fail,1 pre-existing skip. Targeted adapter regression additionally covers opt-out arriving through Hostinger after an owned Resend send (RED→GREEN). No source changes remain untested; final hosted Linux proof still pending.
