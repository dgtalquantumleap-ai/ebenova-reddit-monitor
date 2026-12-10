# Resolve a reviewed notice with a conservative recipient stop

Use the owner-authorized `review_stop` command only after independently reading the canonical mailbox notice and its relevant owned Sent record. A 550 return with a provider/IP explanation is not proof that a mailbox is invalid. Record `ambiguous`, not inferred consent, delivery or permanent failure.

Input: `type`, `source: hostinger`, `receiptId`, exact `payloadHash`, known `outboundId`, matching `recipient`, specific `evidenceRef` (8–200 characters) and `expectedRevision`. The existing command endpoint retains owner-session, origin and CSRF protection. No new HTTP route or access grant.

The journal lock covers version, proof and backup/recovery checks. Exactly one unresolved receipt with the hash must bind to an existing Hostinger outbound for that recipient. The reserved `review-stop-v1:` namespace cannot be submitted through an ordinary stop command. Exact retries append nothing; conflicting evidence, changed scope or stale revisions reject. The command can only add an ambiguous stop and close that exact review; it cannot clear any stop, grant permission or release sending.

Storage remains schema2 with an unchanged initial hash. The event is an existing-format `stop` containing only the original stop fields. Current replay validates its unique receipt/outbound binding. A previous binary can still replay it, adds the stop and keeps the review globally held. Rollback therefore closes readiness safely; never rewrite journal files or remove the stop to make health green.

Deployment: rehearse synthetic cases on isolated staging first; preserve Growth's existing file and original packs. Verify separate encrypted restore, then deploy the tested source to Insights. Check the actual container commit, not only a configuration pin. Before applying the real command, recheck canonical notice/Sent identity, ledger revision, existing stop count and healthy backup. Save encrypted readback-verified checkpoints before and after the one append, without overwriting the running scheduler's status file.

Acceptance: original receipt remains, existing stops remain, only the targeted review closes, repeated command does not increase revision, independent signed readiness returns suppressed for that recipient and contacted for the other known businesses. Health and storage recovery stay healthy. Sending/publishing remain disabled and recurring outreach paused. Client, booking and demo services are excluded.
