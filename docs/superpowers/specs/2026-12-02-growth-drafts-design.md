# Internal Front Desk growth workflow

User-approved scope: the evidence-led first workflow recommended in the December 2 research, staging only, permitted sources, draft-only, no outreach, publishing or subscriptions.

## Approach
Extend the existing Insights repository and AI router; use a separate staging launcher with no monitor worker, Redis, Stripe, Resend, Twilio or publishing integration. A separate SaaS or new general Core executor would expand scope unnecessarily. Existing monitor records and production entry points remain unchanged.

## Workflow
An internal operator reviews curated snapshots of Ebenova's own published website and can add first-party research notes after affirming ownership. Synthetic scenarios are separately labeled and never counted as observed market demand. The operator selects evidence and generates three social drafts and one website improvement brief. Every output cites selected evidence, separates observations from hypotheses, and requires review. No prospect identities or outbound messages are generated in this first slice.

Use the existing AI router with a dedicated task and no fallback: at most five provider attempts for the staging installation, 2,400 output tokens per request, bounded evidence and a durable reservation before a call. This is a request/token safeguard, not a guaranteed dollar cap. Provider errors fail closed without automatic retries. Tests use synthetic completions, not live calls. Live generation requires the existing Groq credential to be connected privately; never fabricate AI output when unavailable.

## Persistence and isolation
One replica; volume-backed JSON with serialized transactions and atomic replacement, dedicated to fixed internal workspace `ebenova-frontdesk`. Persist evidence, generation input hashes, attempt counts and audit entries. Concurrent duplicates do not call the model twice. Restarted unfinished attempts become interrupted and require a distinct operator request. Reject corrupt state and fail closed; do not silently reset quotas. Not a production multi-process database design.

## Access and UI
Password-protected staging with a session cookie, CSRF token and strict same-origin mutation checks. Secret generated locally and stored privately. No signup or customer access. Public health reveals only service, staging and draft-only status. API workspace comes from server configuration, never client input.

An editorial desk: warm paper #f5f2eb, ink #172d2b, teal #17645d, muted #68746c, amber #9a5b18. Georgia headings, system sans body, left-aligned evidence sidebar and draft review area, stacked on mobile. Always-visible “Drafts only” notice. Empty/error states explain the next action. User controls evidence selection, generation, editing and rejection; no publish/send actions exist. Render source/model text with textContent.

## Trust boundaries
Only exact https://ebenova.net first-party URLs for source records; no remote fetch endpoint, arbitrary URL collection or existing scrapers. Notes must exclude personal data and instructions. Treat all evidence/model text as untrusted data. Zod validates input and outputs; fixed channels, bounded text, selected evidence IDs only; no HTML execution. Citation presence is not factual entailment: mark claims unverified and require human review. No automatic source collection or timers.

## Acceptance
Unauthorized requests fail; cross-workspace input rejected; source rights, dates and evidence citations validated; blocked sources rejected; no provider call on invalid evidence/budget exhaustion; concurrency/restart dedup tested; malformed and unsupported claims rejected or clearly review-required; edit conflicts use version checking; retained audit covers generation and edits; no external side effects reachable; desktop/mobile browser checks and hosted staging smoke checks. Full existing suite must remain green.

## Limits
No live social listening, SEO ranking measurement, customer proof, lead qualification, dollar budget guarantee or production readiness claim. Owner notes are assertions, not independently verified evidence. Staging volume snapshot is not an automated recovery program.
