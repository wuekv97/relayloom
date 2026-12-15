# Vault and authorization specification

## Design boundaries

A non-upgradeable Loom instance holds one immutable, conventional six-decimal ERC-20. Each caller creates a named entry keyed by its address. A registry saves a deployment per account and gives indexers a single log source, at the cost of shared contract risk. Vault balances are independent accounting claims. There is no admin, rescue function or operator allowance. Only an owner can fund its entry via allowance or withdraw to itself. Do not send tokens directly. Such donations are uncredited and unrecoverable.

Execution is an ERC-20 transfer adapter. Its only target is the immutable token and its only operation is transfer(address,uint256). This avoids the need to parse selector-specific calldata, approve routers or delegatecall third parties. A conditional payment checks the owner's *vault balance before execution*. No off-chain price or scheduler assertion is trusted. The rule does not reserve funds or maintain a minimum after execution. For a required post-transfer floor, include the payment total in the threshold.

## Invariants before implementation

1. Aggregate credited balances never exceed held tokens, assuming a conventional fixed-supply-accounting token. Deposit requires an exact incoming delta. A failed transfer unwinds the entire distribution. A malicious, rebasing, confiscating, taxed or blacklisting token can invalidate safety or liveness assumptions.
2. Each owner/nonce activates at most once. Owners can burn unused nonces. No caller can withdraw another vault's funds or change a signed destination, amount, token, window, executor or condition. A revocation is terminal.
3. For each id, spending increases only by the exact sum of signed amounts and never above the cumulative limit. Each successful execution consumes a unique positive nextRun value. No two executions are closer together than the interval. Zero interval permits at most one payment.
4. A payment must settle in the inclusive signed time window, no earlier than nextRun. Earlier eligible slots do not stack. nextRun becomes actual block time plus the interval, or zero when no run remains in the spending or time budget. A scheduler must use chain time. Late execution shifts subsequent payments.
5. The signer grants only the signed rule. An executor may censor, delay or race revocation within the permitted window. Owner withdrawals remain available without a scheduler. There is no guarantee of timely inclusion.

## Message format

The [EIP-712](https://eips.ethereum.org/EIPS/eip-712) domain is Relayloom, version 1, chainId and verifyingContract (Loom address). Its final digest is the id. The primary type string is

```text
Permission(address owner,address executor,address token,address[] recipients,uint256[] amounts,uint256 limit,uint256 minBalance,uint256 start,uint256 end,uint256 interval,uint256 nonce)
```

All amounts are token base units. Parallel arrays have 1–16 elements with positive amounts, no zero or Loom recipients. Ordering and repeated recipients matter. Each array is hashed separately over consecutive 32-byte encoded elements. Timestamps and intervals use seconds. Use a fresh random uint256 nonce. Zero executor allows any caller. Anyone can submit the signed permission, including an observer, without changing its effect. Activation is an on-chain grant, and the signature is checked once at activation via [OpenZeppelin SignatureChecker](https://docs.openzeppelin.com/contracts/5.x/api/utils/cryptography#SignatureChecker), including [ERC-1271](https://eips.ethereum.org/EIPS/eip-1271) wallets. Rotating a wallet signer does not revoke a grant. Revoke active ids explicitly, and invalidate unused nonces if signed messages have leaked. Wait for chain settlement and check whether activation won the race. Reorganizations can reverse revocation.

```mermaid
sequenceDiagram
    Owner->>Loom: createVault, approve token externally, deposit
    Owner->>Relayer: sign scoped Permission
    Relayer->>Loom: activate(permission, signature)
    Loom-->>Worker: Activated event
    Worker->>Loom: execute(id, expected nextRun)
    Loom->>Token: transfer signed amounts atomically
    Loom-->>Worker: Executed event
    Owner->>Loom: revoke(id) or withdraw
```
