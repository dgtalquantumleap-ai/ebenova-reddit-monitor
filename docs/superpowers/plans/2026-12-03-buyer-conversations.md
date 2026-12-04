# Buyer conversations implementation plan

> For agentic workers: use superpowers:executing-plans. Implement in the existing isolated worktree.

**Goal:** Turn an anonymized business question into useful draft-only acquisition material and a small manual follow-up queue.

**Architecture:** A separate strict, deterministic workflow over the existing atomic JSON store. Inject it only into staging; existing server authentication protects every command. No AI, collector, publishing or mail connection.

**Tech stack:** Existing Node22, Express, Zod, node:test and browser UI; no packages.

**Spec:** ../specs/2026-12-03-buyer-conversations-design.md

## Global constraints
- Human review required, publishing disabled, no external sending or spending.
- Existing seven packs, monitors, budgets, clients and demo routing unchanged.
- Staging only; 30 briefs; immutable inputs, retry IDs and version-checked outcomes.

## Review focus
- Retries/concurrent updates must not duplicate a brief or lose updates.
- Opt-outs must hide all reusable outreach and stop follow-up dates.
- Synthetic scenarios must never count as buyer interest or conversions.
- Corrupt/missing ledgers must fail closed on restart.
- Contact details and instruction-like input must remain data, never commands or HTML.

## Task 1: Durable workflow
- [x] Write failing tests for creation, strict input/privacy checks, unauthorized actors, retry conflicts, transitions/interest gate, opt-out, dates, concurrency, restart and corrupt ledgers.
- [x] Run tests RED, add lib/growth/buyer-conversations.js and store validation, rerun GREEN.

## Task 2: Protected staging UI
- [x] Add HTTP tests for absent workflow, auth/origin/CSRF/query rejection and no distribution route; observe RED.
- [x] Inject workflow only into growth-staging.js, add protected commands and UI form/results using existing DOM helpers; run GREEN.
- [x] Run complete suite, local synthetic browser desktop/mobile flow, independent review, correct important findings and record limitations. Prepare a staging-only release; do not merge production or enable publishing.
