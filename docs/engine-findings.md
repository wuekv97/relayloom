# Operator review register

Internal review and tests cover reliability boundaries in local software. This work provides no external audit assurance.

| ID | Severity | Component and evidence | Impact | Remediation and verification |
| --- | --- | --- | --- | --- |
| RL-E01 | Medium | Gas estimation initially included our pending transaction. With automining disabled the replacement integration test entered reconciliation. | Delayed replacement and blocked signer. | Pin gas estimation to latest mined state. Test verifies same nonce, calldata, higher fees and winning hash. Closed. |
| RL-E02 | Medium | A checked-out PostgreSQL connection emitted an uncaught error when the test ended its own backend session. | Worker exit during an outage. | Guard checked-out connections, discard broken clients and verify rollback plus successful reacquisition. Closed. |
| RL-E03 | Medium | A receipt could arrive before the scanner indexed that block. The test reverts a local snapshot in that window. | A missing event could strand a pending job. | Retain signed intent until the matching event is indexed. Reorg and rebroadcast test verifies one canonical batch. Closed. |
| RL-E04 | Medium | A previously indexed grant can remain queued across an owner allowlist change. | Operator gas could sponsor a removed owner. | Recheck current policy before signing and submitting. Regression test observes no outbox intent. Closed. Already broadcast transactions may still land. |
| RL-E05 | Low | A single signer serializes broadcasts. Fee escalation stops after three replacements. | A visible stuck transaction can stall later jobs. | Reconciliation warnings and pending alerts. Open operational trade-off. Review fees and pending nonce before intervening. |
| RL-E06 | Low | Historical replay and status aggregates grow with event volume. Historical RPC availability is required. | High latency or catch-up delays after prolonged outages. | Bounded scan ranges and capped response size. Open. Load test and partition history before large-scale use. |
| RL-E07 | Low | Read-only APIs return public chain activity and aggregate operational status. CORS allows browser reads. | Unrestricted network exposure could reveal operator health or consume database connections. | Loopback by default and isolated Docker networking. Rate-limited authenticated proxy is a deployment prerequisite outside local use. Open deployment control. |
