# Growth Desk two-model release — 2026-12-03

Owner workflow: open /growth, choose a saved channel draft, click **Draft and check a copy**, review the separate text, cited evidence and DeepSeek findings, enter review notes and explicitly acknowledge the exact copy. A model verdict never grants approval. Reviewed copies do not enter the original pack or scheduling queue. Publishing remains disconnected.

The initial allowance is seven manually requested copies, with a lifetime maximum US$0.05 reserved for DeepSeek checking. Groq uses the existing account. Every failed/uncertain attempt retains its reservation; refresh or browser retry cannot repeat the provider stages. There is no automatic retry or model fallback. The old five-request pack generator remains disabled in production. Existing packs, monitors and image/discovery quotas are preserved.

Enable only on the existing Insights service: GROWTH_DRAFT_CHECK_ENABLED=true, existing GROQ_API_KEY and DEEPSEEK_API_KEY. Tested models: qwen/qwen3.8-27b and deepseek-flash, official DeepSeek endpoint only. Unsupported configuration disables the feature. One writer and persistent /data remain required.

Rollback: set GROWTH_DRAFT_CHECK_ENABLED=false; if needed restore Insights deployment e5938fd6-a91d-4531-bbde-6473ae34341c. Retain the volume and draftReviews ledger; never reset reservations. Old code ignores the additive ledger and may return its raw provider text to the same authenticated owner in its state JSON. Do not use a downgrade as a data-redaction control.

Verification: 1,041 automated tests passed, one pre-existing Nitter skip; synthetic browser generation/check/review passed without provider calls. Independent review found stale canonical evidence and unbound checker endpoint/model; both received failing regressions and fixes. Current evidence is rechecked before generation, checker dispatch, result completion and human review. Existing non-Growth model routes remain unchanged.

Deferred minor findings: the demo URL validator accepts a changed fragment appended to the required #demo substring; human review must inspect the link. Raw provider output remains privately retained for diagnosis; current state responses omit it, but the prior owner-only endpoint exposes it on code rollback. Neither grants publication permission.

Future policy-version changes need an explicit ledger migration; do not edit the rule hash/version and expect historical runs to validate automatically. Storage remains single-writer JSON, not a multi-replica workflow service.
