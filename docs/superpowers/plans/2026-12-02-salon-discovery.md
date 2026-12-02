# Permitted salon discovery and better drafts

Goal: reduce the founder's acquisition workload with a short, prioritized, evidence-backed review pack. Staging only; no distribution, subscriptions, account creation or customer-system changes.

Approach: extend the existing draft workflow with an operator-triggered connector to Clikiti's explicitly CC BY 4.0 aggregate salon website research JSON. Its published October 2026 study covers 193 independently owned US salon/barbershop websites. It is a nonrandom vendor website audit, not owner complaints, Canadian market prevalence, or proof of lost sales. Alternatives rejected for this slice: unapproved Reddit scraping and paid listening subscriptions. O*NET was researched but would add occupational context rather than direct client-question gaps; defer it.

Connector: fetch only the exact reviewed data URL, reject redirects/non-JSON/oversize/changed license/edition/schema/future publication/expired data, bounded timeout, no credentials. Store at most four relevant aggregate findings with source URL, publication date, US sample scope, license, attribution, limits and normalized-data fingerprint. Never import the scanned-business list or contact details. Rank by the share of sampled sites not answering walk-in, policy, price and hours questions; this ranks content gaps, not sales leads.

Persistence: separate discovery ledger in the existing staging file, initialized only when absent for backward compatibility. Three durable fetch attempts per installation; serialize reservations, deduplicate concurrent requests and repeated content; fail closed on bad input/storage. Previous evidence/packs and the five-attempt AI budget remain unchanged.

Drafts: require discovered evidence plus product evidence for problem-led packs. One concrete client question, practical tip, relevant supported capability, and a clear demo CTA; concise channel-specific prose, avoid technical disclaimers repeated on every post. Add a visual brief (format, headline, concept and alt text), not generated images. Retain required license credits separately and include them on Copy. Separate facts from hypotheses; no named prospect inference. Reject output that promises outcomes or lacks required support/visual briefs.

UI: same editorial design. “Find salon problems” button, visible source/coverage/last-run state, ranked suggested focus and license/scope labels. Selecting evidence stays explicit. No scheduler or periodic polling. Show the rationale and visual concept next to each new draft. Preserve older packs.

Tasks
- [ ] TDD source adapter: fixed URL/rights/schema, useful ranking, bounded fetch, license credits, no arbitrary source access.
- [ ] TDD workflow/state/API: authorization, fetch ledger/retry/concurrency, dedup, retained state, source admission boundary, no AI budget use during discovery.
- [ ] TDD draft contracts/prompt: product+research evidence, optional older-pack compatibility, grounded rationale and visual brief, credited Copy.
- [ ] UI, regression suite, independent review, hosted staging deployment, live source discovery and one improved pack within the remaining three AI attempts. Browser review and restart/retry checks; no extra generation on retries.

Verification focus: source license/schema changes; corrupted discovery ledger; external source injection into model; misleading sampled statistics; existing packs on restart; preserving original production deployment. Review is required before deployment.

Peak Enterprise: potential later supervised pilot. No invitation or customer enrollment is authorized here. Its site did not load through the web research tool; do not claim its current fit is verified.
