# Insights customer-growth pilot

## Product intent

Insights should help Front Desk businesses attract enquiries, then let their existing receptionist handle approved questions and supported workflows. Business value has three separate measures: customer acquisition, staff time saved and workflow outcomes. None is guaranteed by content, model checks or clicks.

Start with Ebenova Front Desk, using the existing Emmanuel demo at https://ebenova.net/#demo . Do not create or reroute a new agent. The owner identified Perfect Touch and Stilt Heights as next pilot candidates. They are not enrolled by this change: the current brief supports only Ebenova's salon/barbershop audience and fixed offer. Before using it for either client's own marketing, add isolated approved business profiles and verify that client's offers, target audience, evidence rights, consent/opt-outs and supported receptionist capabilities. Stilt Heights needs its own service-business profile; do not force it into a salon template. No client data or configuration was changed.

## What the video contributed

Read the original English YouTube transcript for Hey Will Ray, “How I Run a One-Man Web Agency With AI”: https://www.youtube.com/watch?v=t5GBgtGTXVU . Useful passages: 0:20–1:28 research and interest before demo; 2:49–4:24 business value; 4:26–6:26 research, topics and real questions; 8:43–10:49 avoiding speculative demos and recording follow-ups. These are the speaker's experiences, not validated conversion benchmarks or guarantees.

Adopt a truthful, link-free first question and wait for affirmative interest before preparing a demo reply. Use permissioned, anonymized first-party questions to plan useful research and answers, not one-prompt generic content. Do not claim an unbuilt demo exists, promise revenue/rankings, disparage a competitor or bypass Meta restrictions. Content remains a proposal for human review.

## Implemented slice

Buyer conversations is injected only by `growth-staging.js`; the production gateway does not supply it. `/api/growth/buyers/create` and `/update` use the existing internal session, fixed workspace, origin and CSRF checks. No send/publish route, collector, AI generation or provider credentials are added.

Enter an anonymous reference, topic and paraphrased question; confirm rights and absence of private data. Defaults to synthetic. The deterministic output includes a problem hypothesis, truthful opener, research questions and FAQ/SEO outline. The supplied question is data only; it cannot change the fixed offer or execute instructions. No finished SEO article, structured-data deployment or ranking measurement is claimed.

An affirmative response must be manually recorded before the demo reply appears. Sequential statuses are researching → interested → demo_shared → meeting_booked, with pause and terminal opt-out. These labels record human reports, not independent conversion verification. Synthetic examples are excluded from real-interest/meeting counts. A follow-up date is a review list entry, not an automated notification or message.

Inputs are immutable; create retries reuse the same request ID, mismatched input conflicts. Outcome updates require the current version, notes and acknowledgement. At most30 briefs and100 regular events each; two reserved safety events allow pause then opt-out even at the limit. Input fingerprints and complete outcome events are checked against the audit ledger on restart. This detects inconsistent edits, not coordinated tampering of the entire database. Privacy screening is heuristic and cannot establish that free text is anonymized; the operator must review it.

Existing packs, images, budget reservations, discovery and other monitors remain unchanged. The new ledger is included naturally in encrypted state snapshots. The private single-writer JSON store remains an internal pilot, not customer tenant isolation or multi-user CRM.

## Validation and rollback

Local Chrome exercised create → interest → demo reply → opt-out → reload with synthetic data and no provider connection. At390×844, content width375px did not overflow. Final suite:1,073passed, one pre-existing skip. Independent review found audit binding and opt-out-cap defects; both received failing regressions and fixes. Empty input and prototype-key handling also received regressions. No live outreach, publication, model spending, booking or customer setup occurred.

To stop the feature, remove only its staging workflow injection or pin staging to e471791cd62a4dc15eb660c375acb3b48ad42275; retain the volume and all ledgers. That prior release ignores this optional ledger; do not overwrite the data file. This change does not authorize production release or real outreach. Existing production backups and drafts remain on PR103.

## Next useful release

Prepare one isolated business profile per pilot with owner-approved offer, audience, capabilities and demo/action links. Rehearse each with synthetic data before enrolling a real business. Then add an explicit, permissioned enquiry/campaign reference so marketing interest, receptionist handoff and authoritative completed appointments/service outcomes can be compared. Never label revenue verified from a manual status or UTM click. Real distribution remains a separate approval and provider-access task.
