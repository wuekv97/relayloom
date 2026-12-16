# Relayloom threat model

## Boundaries and assets

Protect vault balances, recipient lists, spending ceilings, execution windows, nonces, availability, gas budgets, signing material and the integrity of the execution journal. Rules and payments are public. A signature is a bearer authorization to register a specific grant. The vault enforces the economic boundary. The operator coordinates submission and observes settlement.

```mermaid
flowchart LR
  W[Owner wallet] -->|signature and transaction| L[Loom]
  W -->|exact approval| A[DemoUSD]
  L -->|fixed transfers| A
  L -->|events via RPC| I[Indexer]
  I -->|atomic checkpoint| P[(PostgreSQL)]
  P -->|fenced lease| E[Execution worker]
  E -->|signed intent| P
  E -->|execute id and slot| L
  P --> H[Read API]
  H --> C[Console]
  H --> M[Prometheus]
  H -. metrics cache .-> R[(Redis)]
```

## Assumptions and control points

| Actor or fault | Constraint | Residual risk |
| --- | --- | --- |
| Untrusted relayer | An EIP-712 domain binds chain and contract. Owner, token, executor, recipients, amounts, schedule, minimum and limit are signed. Activation consumes the nonce. | Anyone possessing the message and signature may activate. The same chain id and contract address on a fork do not create a distinct domain. |
| Compromised operator | Only a fixed ERC-20 transfer batch is possible. No admin or arbitrary target. The owner alone can withdraw, invalidate or revoke. | An authorized worker can time a payment within its window, race a revocation, withhold work or waste its own gas. An open rule permits any sender. |
| Bad client, signer or extension | Review all signed fields, id and verifying contract. Bind the RPC to the chain and expected token. Simulate, verify receipts, preserve interrupted authorizations in the tab. | A compromised UI can request different data. An owner key compromise is outside the model. ERC-1271 validity is checked at activation only. |
| Malicious or changed token | Immutable token address, incoming balance delta check, protected external calls, atomic batch rollback. | A proxy token may change behavior. Rebasing, fees, hooks, issuer seizure and arbitrary balances invalidate assumptions. The demonstration token is openly mintable. |
| Duplicate workers, unavailable database | Unique occurrence identity, fenced leases, per-signer lock, durable outbox and on-chain expected-slot check. | Backend delivery can repeat or stop. Only one slot consumption can survive on the canonical chain. A known pending nonce can halt subsequent work. |
| Malicious RPC or reorganization | Chain, token, freshness and height probes, receipt and checkpoint comparisons, re-indexing and replacement checks. | Providers can collude or disagree. A depth threshold cannot prove irreversible rollup settlement. Replays require historical data. |
| Database, network or cache intrusion | Protect signed bytes, credentials and backups. Read-only API, limited signer scope and fee bounds. Redis is outside correctness decisions. | Database writers can censor, expose broadcastable bytes or misreport. Public metadata and readiness can leak activity. Restrict HTTP access and rate-limit. |
| Gas griefing and outage | Testnet sponsor allowlist, gas ceiling, bounded exponential retry, dead letters, readiness checks and alerts. | A sponsored owner can drain a finite gas budget by creating many rules. No global spend budget is guaranteed. Use dedicated low-balance keys and separate signer infrastructure. |

## Incident and signature recovery

If activation submission fails after signing, the signature may already have reached an RPC during simulation. Reopen **New automation** with the same account in the same tab. The browser records only proposed permission fields, never the signature. It checks nonce consumption before retrying or invalidating. Retry signs the same terms with the same nonce. Cancellation submits invalidateNonce. If activation won the race, locate the digest under Automations and revoke it. Confirm the result on the canonical chain. Tab storage can be lost. Save the id and nonce privately before signing, and use [the SDK](../sdk/README.md) to invalidate a known unused nonce after tab loss. Closing the page does not revoke a signature.

For an operator breach stop affected workers, quarantine signing credentials, preserve encrypted evidence and inspect canonical receipts, pending nonces and outbox entries before restoring service. Owners should revoke compromised grants and withdraw as appropriate. Independent parties can still execute open grants. No administrator can pause all vaults. Rotate a named executor by replacing its grants with newly authorized ones. Never clear the database as a substitute for reconciliation. Follow [operations](operations.md) for a stuck nonce, reorg, rollback and dead letters.

See [contract findings](contracts-findings.md) and [engine and client findings](engine-findings.md). The design deliberately avoids the broad execution surface described in [Safe's module security guidance](https://docs.safe.global/advanced/smart-account-modules).
