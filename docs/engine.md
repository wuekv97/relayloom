# Execution design

Relayloom's operator is centralized. Its workers spend their own gas and can submit only what the vault contract accepts. The owner's signature and revocation state live on-chain. The HTTP surface is read-only. Independent callers can execute an open permission even if this operator goes offline. Restricted permissions require their named executor.

## Design constraints

- Delivery is **at least once** while the operator is available and the job is eligible, subject to finite retries. There is no promise that an eligible payment lands. Several workers and independent parties may attempt the same slot. Only the contract can enforce at most one successful execution per permission and due slot on the canonical chain.
- An occurrence is keyed by chain, contract, activation digest and the exact schedule value returned by the contract. The worker never derives recipient calldata or advances time itself. Chain time determines eligibility. PostgreSQL time determines lease expiry and backoff.
- Scanning is idempotent and checkpoints move with the indexed changes in one transaction. Reconciliation checks the checkpoint hash, including after a restart. No finalized row is exempt from canonical replay.
- Workers lease rows with PostgreSQL [SKIP LOCKED](https://www.postgresql.org/docs/18/sql-select.html) and fence writes with a random lease token. Signed intents must commit before broadcast. A dedicated signer may have one outstanding nonce at a time across cooperating replicas. This sacrifices peak throughput to avoid nonce holes. Different signers can progress independently.
- Node HTTP plus viem avoids a second server framework for three read endpoints. PostgreSQL holds the queue, transitions, checkpoints, heartbeats and outbox together. Redis is optional for caching operational reads. Redis, BullMQ or a second broker as the queue would require a second durability boundary and reconciliation protocol.
- The [EIP-1559](https://eips.ethereum.org/EIPS/eip-1559) replacement policy must reuse nonce and exact execution calldata, increase both fees and respect a cost ceiling. Simulation cannot predict ordering changes. [Arbitrum fee accounting](https://docs.arbitrum.io/how-arbitrum-works/deep-dives/gas-and-fees) includes data costs, so gas comes from the target RPC. [Base finality](https://docs.base.org/base-chain/network-information/transaction-finality) has multiple stages. Local depth labels are operational thresholds, never a settlement guarantee.

## Components and trust

```mermaid
flowchart LR
  Owner[Owner wallet] -->|activate or revoke| Loom[Vault contract]
  Loom -->|logs and state| RPC[RPC providers]
  RPC --> Indexer
  Indexer -->|checkpoint and jobs| PG[(PostgreSQL)]
  PG -->|row lease| Worker
  Worker -->|simulate| RPC
  Worker -->|reserve nonce and signed bytes| PG
  PG --> Monitor
  Monitor -->|broadcast or replace| RPC
  RPC --> Loom
  PG --> API[Read API]
  API -.->|scrape cache| Redis
  Prometheus --> API
  Dashboard --> API
```

Every process runs the same scanner, worker, monitor and HTTP service. One process leases at most one new job per iteration. A second process can claim a different job, while the signer lock prevents concurrent nonce allocation. Replicas share a database and the same chain, manifest, owner policy and signer configuration. Use dedicated signers per deployment. Multiple independent databases controlling the same signer violate the coordination assumptions. The operator cannot withdraw someone else's funds. It can censor or delay a job, race revocations or choose execution timing within authorized bounds. A compromised RPC can lie about simulation and cause wasted gas. Cross-provider agreement is not a consensus check.

## Scanner

Each pass probes provider chain ID, head, token address and testnet timestamp. Providers lagging over two blocks behind the highest observation drop out of rotation. Operations retry on the next provider after transport failures. Policy and explicit contract errors are not retried on another provider. RPC retries of a write reuse already signed bytes. A newly produced block can appear between reads, so the contract always rechecks eligibility.

A scanner ingests at most 500 blocks in a pass. It verifies successful receipts for sponsored Executed events, reads changed sponsored permissions and status at the end of that range, then rereads the checkpoint hash. For unlisted owners it indexes Executed logs without an additional receipt request or schedule lease. Updating the previous hash with a compare-and-swap prevents races between scanners. Canonical executions update the keyed occurrence even when submitted by an independent caller. Their local attempt count can be zero. A revoked slot, an existing payment and a future occurrence are distinct history records. The scanner skips next slots above JavaScript's safe integer range. They are outside the scheduling horizon of this service.

A head below the indexed tip is treated as an unavailable provider until the checkpoint can be compared. A different hash at the checkpoint marks prior jobs orphaned, removes stale receipt fields and triggers a replay from deployment in bounded ranges. The journal survives the rebuild. The worker waits for catch-up before claiming new jobs. Keep sufficient historical state and receipts on each provider. Silent log omission, invalid chain history and long replay periods remain operational risks.

## Occurrence lifecycle

```mermaid
stateDiagram-v2
  [*] --> scheduled
  scheduled --> simulating: chain time reached
  simulating --> waiting: balance below requirement
  waiting --> simulating: poll again
  simulating --> ready: commit signed intent
  ready --> pending: broadcast
  pending --> replaced: raise fees
  replaced --> pending
  pending --> reconciling: ambiguous outcome
  reconciling --> pending: recover bytes
  pending --> confirmed: canonical Executed log
  confirmed --> finalized: depth threshold
  finalized --> orphaned: checkpoint changed
  orphaned --> scheduled: replay
  simulating --> retry: preparation failure
  pending --> retry: revert or nonce conflict
  retry --> simulating
  retry --> dead: attempts exhausted
  simulating --> expired
  scheduled --> revoked
```

The diagram shows principal paths. An indexed canonical success or owner revocation can supersede an in-flight transition. Fencing clears leases during replay. A database trigger appends state and hash changes to the transition journal. Only chain evidence marks a job confirmed. If a transaction receipt arrives before its log, the outbox stays available until the scanner durably indexes the matching hash. This closes a failure window where an unindexed receipt disappears in a reorganization.

A 60-second lease governs simulation and a separate lease governs each outbox poll. Waiting for funds does not consume an attempt. Insufficient gas, failed preparations, mined reverts and nonce conflicts feed a six-attempt budget with exponential backoff capped at 60 seconds. A PostgreSQL advisory lock covers fee estimation, nonce acquisition, simulation, signing and transactional reservation. When configured, the same database transaction charges the [daily signing limit](operations.md). The signer is a dedicated Anvil JSON-RPC account or a local testnet account. Both sign before submission. The worker verifies chain, sender, target, calldata, zero value, nonce and gas bounds on signed bytes. Protect database snapshots like operational signing material because the outbox includes broadcastable transactions.

Pending intents poll every two seconds at minimum. Replacement uses the same slot and nonce, bumps both fees by at least 25% plus one wei, takes higher fresh estimates, and respects configuration ceilings. Gas estimation pins the latest mined state so the worker's own pending execution does not mask an otherwise valid replacement. Three bumps exhaust automatic fee escalation. A still-visible pending transaction then remains in reconciliation, blocking the signer. An absent transaction can be retried after a fresh check. If eligibility changes while a nonce is pending, the monitor retains the reservation and suppresses fee bumps and rebroadcasts while ineligible. A persisted observation survives restarts and provider changes. If a previously observed transaction disappears and stays ineligible, reconcile the signer manually before resuming. A lost acknowledgement followed by a crash may cause a rebroadcast. The contract still consumes one authorized slot on the winning chain.

## API

All endpoints accept GET only. Keep the service private. Route owner-filtered status through a same-origin reverse proxy with request limits. No URLs, secrets, signed bytes, database handles or transaction submission routes are exposed.

| Resource | Semantics |
| --- | --- |
| `/health` | HTTP 200 after a successful pass inside the heartbeat window, with a healthy RPC and reachable database. Otherwise 503. Cache is optional. |
| `/v1/status?owner=0x…` | See [Status and Job](../engine/src/types.ts). One owner is required outside local Anvil. Returns up to 100 matching jobs. Sponsorship reflects eligibility and remaining quota. Counts, current head, provider timings and worker heartbeats are global to this deployment. Each job includes up to 32 ordered transitions. |
| `/metrics` | Prometheus gauges. Optional Redis cache expires after two seconds. A scrape without observations returns NaN for mean preparation time. |

Slots use Unix seconds. Receipt gas is a decimal string when fetched and null otherwise. Timestamps are ISO 8601. Job keys are the pair of digest and slot within a deployment. Queued includes future, retrying, waiting and simulating jobs. Pending includes signed, submitted, replaced and reconciling jobs, even if an eligibility change has retired the associated rule while the nonce remains unresolved. Retries count attempts beyond the first per job. Mean preparation time includes checks, simulation and signing for the latest signed attempt per job. A worker heartbeat expires after 30 seconds during active scans or after a longer scheduled sleep plus 30 seconds. HTTP readiness and the latest on-chain view are separate signals.
