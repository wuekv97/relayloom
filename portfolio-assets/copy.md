# Relayloom portfolio copy

## Short product description

Relayloom lets vault owners authorize recurring payments, scheduled transfers and treasury distributions with explicit spending limits. A Solidity contract enforces each rule. A TypeScript service submits due payments and records what happened, from the first simulation to the confirmed transfer.

## Upwork portfolio

### Web3 Transaction Automation Infrastructure | Solidity & TypeScript SDK

Built an independent Web3 project for scheduling ERC-20 payments. Owners sign EIP-712 rules that specify recipients, timing and spending limits. The Solidity vault rejects duplicate payment slots. TypeScript workers coordinate through PostgreSQL and recover from dropped RPC responses, fee replacements and chain reorganizations. A React dashboard tracks permissions and receipts. Local testing covered all 24 reported vault branches and 15 backend scenarios. The demo uses Anvil and test tokens.

**Skills** — Solidity, Foundry, TypeScript, PostgreSQL, viem

## Halcyon Labs website

### Relayloom

#### A payment schedule with a spending limit the wallet can verify

A recurring transfer sounds simple until a worker sends it twice. Relayloom explores how to keep payments moving through network failures while giving the vault owner precise control over what leaves the account.

![Local Relayloom dashboard with recurring payments, treasury distributions and remaining spending limits](overview-1440.png)

**One signature defines the rule.** The owner reviews the recipients, amounts, schedule, spending cap and executor before signing. An on-chain vault checks each payment against that authorization. Owners can withdraw their available funds and revoke future runs. Every rule draws from the same available balance.

**A retry keeps its identity.** The worker records the signed transaction before broadcasting it. If the connection drops, another worker can recover the same payment. Even if two callers compete, the contract accepts only the current due timestamp. The first successful execution consumes it.

**The dashboard shows what happened.** Owners can follow a payment from its scheduled time to its transaction hash, inspect a failed attempt or see why a rule is waiting for funds. Developers can integrate the same workflow through the TypeScript SDK.

In a local run, 25 independent rules produced 25 distinct executions and the expected vault debit. Testing also covered a receipt disappearing during a chain reorganization and an owner withdrawing funds while a payment was pending.

Relayloom is an independent Halcyon Labs engineering project. The demonstration uses a local blockchain and test tokens. The supplied scheduler is operator-run. Owners can also open a rule to independent executors.

[Watch the local demo](demo.mp4) · [Explore the engineering case study](case-study.md) · [See the architecture](architecture.png) · [Inspect the contract flow](contracts.png)
