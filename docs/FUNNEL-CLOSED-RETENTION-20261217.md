# Closed public-funnel storage candidate

This candidate does not enable ingestion, emails, publishing or outreach.

Paused retention now expires raw event data after seven days independently of the sender. Reservations, delivery uncertainty, replay tombstones and admission budgets survive maintenance. A missing ledger, active writer, clock reversal or failed integrity check fails closed. The boolean maintenance health check rejects extra parameters/methods and becomes unhealthy after 26 hours without success.

The all-scope backup reader uses `/data/growth/funnel-production`, never the internal trial ledger. Public archives and receipts use `funnel-public-v1/`; their source and object metadata must match the separately provisioned public ledger identity. Existing internal archives are preserved. Tagged telemetry archives expire after seven days even with capture disabled.

Validation: prescribed full suite 1,216 passed, one existing skip; paused-ledger backup/retention, wrong identity, same-day cutover, clock reversal, busy writer and stale health tests passed. An additional broad Node discovery run included six manual integration entrypoints without their required service environment and failed; it is not the prescribed release suite or evidence of hosted recovery.

Release gates remain: scoped storage credentials, Canadian live backup/restore, public receiver archive/restore, hosted source readback, independent failure/recovery alerts and exact closed deployment approval. Local test success does not satisfy those live gates. No source sender or recipient-facing mail is enabled by this change.

Rollback: keep capture/email off, retain both ledger directories and archive namespaces, and restore the prior running commit `1732598e78f92e480b9e4fa4d9285af905b2fc36`. Do not roll public backup configuration back to the internal namespace. If the old runtime is used, retain the independent maintenance job; old code alone does not provide paused retention.
