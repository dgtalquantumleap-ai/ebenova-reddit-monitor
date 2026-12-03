# O*NET source-to-draft pilot — staging only

User authorizes one reliable permitted source connected to Growth Desk in staging, tested end to end. Existing monitors, seven editorial packs, production and Nigerian Page excluded. No publishing or paid generation.

Source: existing fixed official O*NET license + two occupation pages. Live preflight passed and license confirmed CC BY4.0 with attribution/modification notice. Occupational context must never be labelled buyer complaints or intent. Use a deterministic callback-content template to avoid spending more or resetting exhausted AI budgets.

Design: one staging-only Connect action invokes the existing discovery collector, validates/saves source evidence, ranks the supported callback topic, then atomically saves a separately identified three-channel draft pack. Reuse existing discovery quota (no reset); new durable single-connection ledger handles single-flight/idempotency, failure and interrupted recovery. No blind retry. Previously existing packs, schedules, AI/image budgets untouched. Full source credits remain in each social caption. UI shows provenance and limitations.

Steps: RED/GREEN tests for traceability, unauthorized input, retries/concurrency, failed/stale source, corruption and restart; implement ledger/compiler/orchestrator/API/UI; run full suite and independent review; deploy only existing staging service from this new unmerged branch; run one live check and assert old state preserved.

Completed: 1,016 tests passed / zero failed / one existing Nitter skip. Independent final review found no blockers and ran all18 pipeline/server tests. Regressions first failed for preexisting high-ranked research hiding the topic and expired cached context; both passed after correction. Interrupted checks are retained across restart and cannot retry automatically.

Hosted staging: code `756e49e4256f14b6caf1e40d4752f8a90651cd87`, deployment `7e64890a-b06c-47fd-a292-76f2ef89dd2d`, draft PR99 (unmerged). Existing discovery collector fetched its fixed O*NET license and task pages. Pipeline saved pack `8d77ab36-7eb6-4d25-8c3d-c2079133f6a4`, all three channels draft, O*NET/USDOL-ETA attribution and license included, buyingIntent=not_established. Private Facebook template returned PNG. Same-request replay returned the same pack. All ten previous packs and the seven-pack editorial import ledger matched the before snapshot exactly; schedules, AI attempts5/5 and image attempts2/2 unchanged. Discovery checks increased2→3 without resetting limits. Connection reads now reuse the saved result; no periodic source scans or automatic refresh are installed.

Production remained on deployment `e35fea6c-340e-42fa-9760-53264c50f613` / main with no staged changes. No monitor code, existing drafts, Meta/Page settings or provider keys were changed. No model generation, publication, outreach or ads occurred. Publishing remains false.

Rollback limitation: after a signal-origin pack exists, older writers do not understand that origin. Retain the volume and use a forward fix or stop only staging rather than downgrade its state writer. Source data is occupational context, not personal information or buyer complaints.
