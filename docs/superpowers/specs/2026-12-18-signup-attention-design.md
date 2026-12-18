# Signup needs attention — staging design

Owner-authorized scope: build and test a read-only Needs attention panel in staging. Email dispatch off; human approval required; publishing disabled; recurring outreach paused; existing clients unchanged.

Use the existing seven-day, consented telemetry event ledger. A derived view avoids another store, new collection permissions and migrations. Aggregate-only counts cannot explain individual incomplete journeys; contact-level monitoring would collect more than this task needs. No new source instrumentation or personal data is added.

Under Website and signup observations, show confirmed form validation failures immediately, and signup starts or signup clicks with no observed account creation after 30 minutes. Label the latter possibly left signup, not confirmed abandonment. Completion on the same native source/journey resolves the issue regardless of delivery order. Website clicks join native steps only by the existing exact consented journey ID. Canada and U.S. native journeys remain separate. Ordinary visits do not create attention items.

Show a pseudonymous journey code, Canada/U.S. signup service (not inferred business location), last observed step/time, safe category, and suggested manual investigation. Never expose raw IDs, references, contact information, form values, provider responses or credentials. Return at most 50 items, exact total and truncation state. The authenticated owner route is the only read surface. No per-journey outreach action, timer, background polling or email sender.

Feature defaults off via GROWTH_FUNNEL_ATTENTION_ENABLED. Retention remains seven days; sanitized recovery intentionally omits raw events, so recovery hold must show limited coverage rather than a healthy empty history. No claim to track checkout, payment, provisioning or activation through this source. Refresh is explicit and read-only. Empty, unavailable, recent-in-progress and reduced-coverage states must be clear.

Visual direction: retain the existing Segoe UI/Georgia type and teal/neutral palette; introduce a restrained dark amber warning border. Left-aligned list, native details for investigation guidance, visible keyboard focus, 44px refresh target, no animation, one-column mobile layout. No redesign of existing drafts.
