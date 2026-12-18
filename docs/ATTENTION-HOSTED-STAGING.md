# Needs attention hosted staging

Scope: existing Growth Staging project `e66d82fa-8946-4b97-9b4d-cedfbb15a0d3`, environment `5b93b0c9-1fc2-4d7a-8118-9b1e9b9b65f6`, service `86cdcba0-86c6-45d1-9f8d-82c34d97350c`. Built on its exact deployed staging baseline `739ad47`; production-baseline feature commit `7fca6be` is not deployed wholesale. Existing business workspace, observed-event, weekly-review and scheduling experiments stay present. No schema/dependency change or new hosted service.

The Needs attention panel uses the same deterministic model and renderer as the local candidate. Hosted staging mounts a clearly labelled, in-memory synthetic rehearsal, with three attention items and one recently active journey. It does not read real visitor data, modify the campaign ledger, create accounts or call providers. Existing owner session, same-origin and CSRF controls protect all reads and scenario changes. GET refresh is read-only. Only an authenticated POST can select review/resolved/recovery/unavailable fixtures; all changes affect memory only. Restart returns the review fixture.

Enable `GROWTH_FUNNEL_ATTENTION_ENABLED=true` only here, with `GROWTH_STAGE_MODE=staging`, `GROWTH_FUNNEL_EMAIL_ENABLED=false` and `GROWTH_BUSINESS_REAL_SIGNIN_ENABLED=false`. The adapter rejects other hosted project IDs or enabled mail. No production secrets or source connections are copied. Publishing stays disabled, human approval required and outreach paused. The production site is excluded.

Validation before deployment: 1,270 passed, zero failures/cancellations, one existing skip on supported Node22 with concurrency four. Six feature/renderer HTTP tests cover scope guards, fictional resolution and recovery, owner authentication, CSRF, unchanged stored state, safe DOM text and refresh/logout errors. Prior production-baseline tests independently exercised actual signed ingestion, durable restart/deduplication and sanitized recovery; this staging facade makes no claim to retest live ingestion.

Deployment must preserve `/data` volume `271215a9-3394-43c9-99c0-2e6f66187a0f`, existing backup settings, single replica, port 3034, serverless sleep, build/start commands and domains. Roll back only this service to deployment `80a5aebc-5e83-46c9-8649-a4d486a267d2` / commit `739ad47`, leaving email flags false. Alternatively set the attention flag false. No data migration or fixture cleanup is needed.

Hosted desktop/mobile results and exact deployment receipt are recorded separately after verification. Production remains unchanged pending a separately approved release.
