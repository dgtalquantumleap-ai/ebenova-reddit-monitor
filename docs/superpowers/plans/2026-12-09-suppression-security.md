# Staging dependency and closed-error remediation

User authorization: resolve all dependency advisories including two critical, and uniform suppression error responses, in staging. No emails, production/client changes or recurring outreach.

Baseline: ee407ee, Node22 1152 tests/1151pass/0fail/1existing skip. Existing isolated worktree reused; hosted service pinned to old commit until final checks pass. Existing stacked draft PRs remain untouched.

1. Audit existing tree and trace exact fixes. Apply compatible audited patches first, then only required explicit existing-package major upgrades, inspecting migration/API contracts. Do not use blanket force or suppress advisories. No new unrelated direct packages.
2. Reproduce missing closed error fields in both raw provider ingress and protected suppression routes (including shared parser/auth/CSRF errors). Use a scoped response boundary: sendingEnabled=false,canSend=false on suppression responses; keep status codes and unrelated APIs unchanged.
3. Cover any necessary Zod/cron/Apify compatibility changes with offline fixtures. Existing stored valid data and malformed input rejection must survive; no scans, provider calls, emails or scheduler activation.
4. Full Node22 sanitized test suite and actual entrypoint normal/broken-ledger rehearsals; dependency audit must show zero. Inspect clean-install dependency tree and do one independent read-only review required by requesting-code-review. Fix any Important findings with regressions.
5. Push and pin only existing Growth staging to reviewed commit. Verify hosted Linux build/rehearsals/health/auth and production unchanged. Capture exact dependency delta, audit receipt and rollback instructions. Preserve all volume state, live hooks unmounted and outreach PAUSED.

Risk: required Zod4 changes validation defaults/record signatures; node-cron4 removes scheduled/runOnInit options; Apify4 upgrade only if required after compatible updates and local Actor API contract checks. Any source capability not locally testable remains explicitly unverified; do not activate it to test.

Execution ledger:
- Baseline1152tests/1151pass/0fail/1skip. Existing isolated staging worktree reused; new fix/suppression-security-20261209 branch. Open stacked draft PRs checked, left untouched.
- Fresh official npm audit confirmed31(2critical/14high/15moderate). Compatible patch pass removed both critical. Only necessary explicit existing-package major upgrades applied; qs pinned via patched-major6 override. No blanketforce, no advisory suppression.
- Error-contract regressions failed on absent false flags; owned provider404 reproduced HTML fallback. Scoped response middleware and JSON404 fix passed. Unrelated API response contract remains unchanged.
- Query-parser advisory reproducer failed with TypeError before fixed override; passed afterward.
- Eight targeted regressions/compatibility checks pass. Normal and broken-ledger actual entrypoint rehearsals pass,0emails and unchanged Growth bytes. Upgraded full suite initially1157/1156pass/0fail/1skip; final complete current suite pending.
- Fresh separate npmci with ignore-scripts succeeded279packages. npm10 ls reports only two optional orphan WASM entries (@img/sharp-wasm32 and @emnapi/runtime), both integrity-pinned in lockfile via platform wrappers; no missing/invalid mandatory version issue after secure qs range. This diagnostic is retained, not misreported as a clean ls exit.
- Complete audit (including optional graph) is0vulnerabilities; final clean-install audit receipt pending. Final independent review and hosted deployment proof pending.
Final local release verification:1160tests,1159pass,0fail,1pre-existing skip under sanitized Node22.23.4. Eight new targeted checks pass. Actual normal and broken-ledger boots pass. Complete clean-install audit reports0 across all severities, including optional graph. Review and hosted proof remain pending before any pin changes.
