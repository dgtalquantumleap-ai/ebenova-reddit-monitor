# Cloudflare backgrounds and branded social templates

Approved direction: Groq remains the text provider. Add Cloudflare FLUX.1 schnell for original backgrounds, with typography/branding rendered inside Insights using the approved Sharp dependency. Compare a capped background test with a template-only version. Staging only; no distribution credentials or production changes.

Alternatives: whole-image AI generation gives inconsistent text; templates alone are reliable and free of image inference but less varied. Use both explicitly, with no automatic provider fallback. Keep the existing optional OpenAI adapter for compatibility, off unless selected and separately configured.

## Implementation

- Pin Sharp; bundle an openly licensed font and its license so Linux rendering does not depend on installed fonts.
- Add a fixed Cloudflare REST adapter, account-ID validation, bounded JSON/JPEG response, four diffusion steps, no URLs/model overrides/retries. Prompts contain only proposed visual concepts, no account/customer secrets. Generate backgrounds without text.
- Render a 1080x1350 branded PNG using fixed copy from the saved brief, escaped markup, bounded text fitting and strict raster decode/pixel limits. Generated backgrounds occupy an illustration panel, not the text area. Clearly label illustrative business scenarios; keep source credits with captions.
- Reuse the durable two-attempt image ledger for Cloudflare calls. Preserve existing assets and source hashes. Add provider provenance; require explicit server configuration and a separate confirmed spending gate. No text-budget reset.
- Add authenticated template previews/downloads with content-hash validation, bounded cache and render-rate limit. Template rendering makes no provider request and does not consume the image quota. Human review remains required.
- Test fixed request contracts, malformed/oversized output, safe rendering, source binding, retries, caps, configuration fail-closed and authenticated routes. Run full regression suite, one independent review, and visual QA. Deploy only isolated staging with live generation off.

## External gate

Cloudflare currently opens signed out. Inspect the user's Workers AI plan/remaining shared allocation after sign-in, then prepare only Workers AI Read access scoped to the selected account, storing the token on only the staging service. Cloudflare's REST documentation says this permission permits inference; its name does not imply metadata-only access. Credential creation requires at-action approval. No paid plan upgrade, spend allowance increase, API inference or quota reset is authorized by a mock-only test. A real test stays within verified allowance and the existing two-request cap; otherwise report the exact cost for approval. Official permission reference: https://developers.cloudflare.com/workers-ai/get-started/rest-api/.

Baseline: 973 total / 972 passed / 1 pre-existing skip with network permission. Sandbox-only run had the existing outbound-webhook timeout test fail because networking was refused; no application failure under network-enabled rerun. PR98 is the only open PR. Branch feat/insights-growth-drafts, base b18c702.

Execution: pinned approved Sharp 0.35.6 and bundled Lato Regular/Bold plus SIL license. Implemented fixed Cloudflare background adapter and portable branded template renderer, private content-bound previews, explicit configuration/spending gates and compatible provenance. Focused tests passed. Final review found valid multiline headlines blocked state loading; persisted API regression RED (400 instead of200) → GREEN after display-only whitespace normalization. Full suite980 total/979passed/one existing skip/zero failed. Local Chrome template dimensions1080x1350 and private controls verified; clipboard data not verified. Hosted counters captured before deployment: text5/5, source2/3, image0/2. No requests/counters reset, live image inference or credentials used.

Hosted correction: deployment2034828 failed because Nixpacks selected its legacy Node18 default. Selected supported Node22.x via package engines, without changing production variables. Repeated full suite on downloaded official checksum-verified Node22.23.5,979passed/one skip. Runtime configuration is recorded explicitly; no credential/cost/ledger changes accompany this correction.
