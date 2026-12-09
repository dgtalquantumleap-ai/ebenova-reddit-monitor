# Email Suppression Staging Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement task-by-task.

**Goal:** Test a durable shared eligibility ledger using synthetic addresses, with no sending capability.
**Architecture:** New isolated file-backed ledger follows Growth's transaction pattern, with an exclusive filesystem lock and atomic replacement. Protected staging-only HTTP commands expose simulation, never live provider ingress. No existing Growth state schema change.
**Tech Stack:** Existing Node, Express, Zod and node:test; no new packages.
**Spec:** ../../../insights-frontdesk-trial/EMAIL-VERIFICATION-AND-SUPPRESSION-PROPOSAL-2026-12-09.md (user approved staging build 9 December).

## Constraints
- Only .test/.invalid recipients; workspace ebenova-frontdesk and business ebenova-internal.
- Always sendingEnabled=false; no SMTP/Resend imports or transport injection.
- No production integration, live webhook, new credential, existing customer state or seven-post changes.
- Existing paused outreach remains paused.
- One dedicated file, one replica. Stale filesystem lock fails closed; never auto-delete it.
- Hosted/production rollout remains separate; local staging HTTP rehearsal is required here.

## Review focus
- Invalid/mismatched signatures, duplicate identity with changed content, stale events.
- Cross-workspace and actor spoofing; operator API reuses existing authenticated principal.
- Marketing-only opt-out versus all-mail bounce/provider suppression.
- Restart durability and concurrent instances; stale snapshot cannot permit simulated dispatch.
- Corruption and failed persistence never become an allow decision.

## Tasks
- [ ] Read repository baseline; create focused branch in existing isolated worktree.
- [ ] Add failing tests: lib/growth/email-suppression.js exports and persistent workflow.
- [ ] Implement lib/growth/email-suppression.js and email-suppression-store.js; synthetic-only records, signed simulation events, explicit operator commands, fail-closed decisions, atomic simulated dispatch.
- [ ] Add protected HTTP routes to server.js behind optional emailSuppression only; exclude from production gateway.
- [ ] Wire only growth-staging.js using separate email-suppression.json and existing staging sign-in; no new provider secret or sending credentials.
- [ ] Test rules, replay, authorization, expiry, restart, corruption, unavailable store, HTTP access/CSRF/origin and no-network behavior.
- [ ] Run focused tests and full regression suite; boot local isolated staging with a generated in-memory password and synthetic state, rehearse.
- [ ] Review exact diff and document findings/limitations. Keep branch unmerged, production untouched.
- [x] Create only approved DMARC alias and verify expanded Hostinger list; no outgoing email.

## Baseline
Existing linked worktree, clean initial branch docs/internal-result-rollout-20261204, new feature branch feat/email-suppression-staging-20261209.
GitHub open PR search returned none. npm shim unavailable; node --test is equivalent package test command. Initial sandbox suite was blocked by loopback EACCES; repeat with approved loopback access.
