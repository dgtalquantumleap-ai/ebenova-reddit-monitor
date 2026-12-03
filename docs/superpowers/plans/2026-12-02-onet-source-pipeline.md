# O*NET source-to-draft pilot — staging only

User authorizes one reliable permitted source connected to Growth Desk in staging, tested end to end. Existing monitors, seven editorial packs, production and Nigerian Page excluded. No publishing or paid generation.

Source: existing fixed official O*NET license + two occupation pages. Live preflight passed and license confirmed CC BY4.0 with attribution/modification notice. Occupational context must never be labelled buyer complaints or intent. Use a deterministic callback-content template to avoid spending more or resetting exhausted AI budgets.

Design: one staging-only Connect action invokes the existing discovery collector, validates/saves source evidence, ranks the supported callback topic, then atomically saves a separately identified three-channel draft pack. Reuse existing discovery quota (no reset); new durable single-connection ledger handles single-flight/idempotency, failure and interrupted recovery. No blind retry. Previously existing packs, schedules, AI/image budgets untouched. Full source credits remain in each social caption. UI shows provenance and limitations.

Steps: RED/GREEN tests for traceability, unauthorized input, retries/concurrency, failed/stale source, corruption and restart; implement ledger/compiler/orchestrator/API/UI; run full suite and independent review; deploy only existing staging service from this new unmerged branch; run one live check and assert old state preserved.
