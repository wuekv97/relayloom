# Relayloom

## How to retry a payment without paying twice

A worker sends a token transfer. The RPC connection closes before the worker gets an answer. From the scheduler's point of view, a payment that never left the machine and one already on its way into a block can look identical.

Relayloom is an independent Halcyon Labs engineering project that explores this problem from both sides of the wallet. The owner defines exactly what can be spent. An execution service can recover from a lost response, but the vault decides whether a particular payment is still due.

[Watch the 83-second local demonstration](demo.mp4) · [Run the application](../docs/local.md) · [Review the worker tests](../engine/test/lifecycle.test.ts)

![Relayloom showing six seeded automation rules with spending limits and next execution times on local Anvil](overview-1440.png)

## Start with the promise the owner makes

In the recording, the owner deposits 500 dUSD into an existing vault and authorizes a payment of 125 dUSD every hour, capped at 750 dUSD. The owner then watches one payment settle locally and revokes the permission.

That cap permits at most six successful transfers. It does not reserve 750 dUSD. The owner can still withdraw the available balance, and another active rule can draw on the same funds. A shortfall makes the worker wait. Revoking the grant stops later runs once the revocation takes effect on-chain. It cannot reverse the first payment.

Those distinctions shaped the console. Before signing, the owner sees each recipient and amount, the cumulative limit, the execution window and who can call the contract. After activation, a spending bar shows how much of that specific authorization has been used. A separate vault view shows what the owner can withdraw right now.

## Give the executor a small interface

The Solidity contract holds one supported ERC-20 and keeps separate balances for each owner. A single deployment gives the indexer one event stream. It also concentrates contract risk, so the permitted operation is deliberately narrow.

An owner signs an EIP-712 permission that binds the chain, verifying contract, token, executor, recipients, amounts, schedule, spending cap, balance condition and nonce. The contract verifies the signature at activation, including ERC-1271 contract wallets. It consumes the owner's nonce and stores the rule under its typed-data digest.

The execution call takes just two arguments, the digest and the expected due timestamp. The caller has no recipient field to change and no arbitrary calldata to supply. A treasury distribution can include up to 16 transfers. If any transfer fails, the entire batch rolls back.

![Contract diagram showing the owner vault, typed signature, activation, eligibility checks, accounting and atomic ERC-20 transfers](contracts.png)

The signed rule can name a single executor or allow anyone to submit it. The bundled scheduler is centrally operated. Its availability matters for timely execution, especially when a rule names that operator. A vault owner can withdraw or revoke directly through the contract.

## Give every payment a stable identity

Suppose two workers see the same hourly payment. The first executes successfully. The contract advances the next due timestamp to the current block time plus one hour. The other worker still carries the old timestamp, so its call fails even if the transaction arrives an hour later.

This also defines how a late payment behaves. A three-hour outage cannot release three missed installments at once. The next interval starts when the delayed transfer actually succeeds. That choice trades calendar precision for a predictable minimum gap between payments.

The database uses the same identity as the contract. Each job belongs to a chain and contract, a permission digest and a due timestamp. Transaction hashes can change during fee replacement without changing which payment the operator is trying to make.

![System diagram tracing a signed permission through Solidity, indexing, the PostgreSQL queue, execution and reconciliation](architecture.png)

## Recover across the database and blockchain

An indexer reads contract events, checks the block hash and commits the resulting jobs together with its checkpoint. Workers lease due rows through PostgreSQL. A new lease supersedes the old worker's right to update the row. The service checks eligibility, simulates the call, estimates gas and stores the signed transaction before sending it.

A restarted process can inspect the receipt, check the signer's nonce or submit the same signed bytes again. When a pending transaction needs a fee increase, the replacement keeps its nonce and payment arguments. The service permits one outstanding nonce per signer. A stuck transaction can therefore delay later jobs, a cost the operator can see through the execution explorer and monitoring alerts.

Three failures were particularly useful during development.

| Failure reproduced locally | What changed | Regression evidence |
| --- | --- | --- |
| A receipt appeared and its block disappeared before the event scanner reached it. | The operator keeps the signed transaction until the scanner has durably indexed the matching execution. | Reverting an Anvil snapshot in that window still produced one canonical payment. |
| A worker's own pending transfer made a fee replacement appear ineligible during gas estimation. | Estimate against the latest mined state. Recheck the permission before replacement. | With mining paused, both fees increased while the nonce and calldata stayed fixed. The scanner recorded the winning hash. |
| The owner withdrew funds after signing while a transfer was awaiting inclusion. | Keep the nonce reserved and stop fee increases and rebroadcasts while the payment is ineligible. | The pending hash remained unchanged. After the transfer mined and reverted, the worker released the reservation. |

The queue can deliver work repeatedly. The contract enforces at most one successful payment per due timestamp on the canonical chain. No component promises that a payment will land within its window.

## Make the evidence inspectable

The dashboard combines direct contract reads with the operator's execution journal. Opening a job reveals its attempts, hash, gas use, confirmation depth and state transitions. The TypeScript SDK exposes the same permission format, signing, simulation, status and revocation operations for integrations.

[Inspect the execution explorer](executions-1440.png) · [View the SDK reference](../sdk/README.md) · [Read the operational runbook](../docs/operations.md)

| Verification | Observed result |
| --- | --- |
| Solidity | 16 Foundry tests passed locally and on each pinned historical fork of Base Sepolia and Arbitrum Sepolia. Foundry reported 24 of 24 branches covered in Loom and 35 of 38 across the full report including test infrastructure. |
| Stateful testing | 128 sequences of 64 actions exercised 8,192 calls without unexpected reverts. |
| Execution service | 27 tests passed, including concurrent claims, signer contention, RPC timeouts, database interruption and chain reorganizations. |
| Browser | Playwright drove a local wallet through funding, four typed authorizations, one-time and treasury settlement, a waiting condition, revocations and withdrawal. |

A local benchmark ran 25 independent one-time rules. The harness checked distinct transaction hashes and the exact aggregate vault debit. Median preparation took **12.25 ms** and the 95th percentile took **16.12 ms**. This interval included eligibility checks, simulation, fee estimation, signing and persistence. Immediate Anvil mining and omitted polling sleeps make the result useful for comparing worker changes. It cannot predict public network settlement times.

[Contract measurements](../docs/contracts-tests.md) · [Benchmark method and results](../docs/engine-tests.md) · [Operator review](../docs/engine-findings.md) · [Contract review](../docs/contracts-findings.md)

## Where the evidence ends

The recording and screenshots show a local deployment with freely mintable dUSD test tokens. The fork tests ran against historical chain state without broadcasting to either testnet. The [live console](https://relayloom.app/console) runs on Fieldnet, a test network with a single operator. A Base Sepolia or Arbitrum Sepolia deployment and an independent security audit remain outstanding. The Compose configuration and monitoring rules passed local checks. A Docker daemon timeout prevented a live container-stack test.

Relayloom's central design decision is visible in the smallest call in the system. The worker can ask the vault to execute a specific payment that is due. Only the owner can define that payment.
