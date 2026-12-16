# Contract deployment and recovery

The local stack deploys DemoUSD and Loom and registers eight signed grants. See [local setup](local.md) for the one-command launcher. Both testnets use the same freely mintable six-decimal **dUSD** token. It is not backed, redeemable or economically meaningful. No known testnet deployments or verified addresses are asserted here.

## Build and validate from the repository root

```bash
npm ci
export PATH="$PWD/node_modules/.bin:$PATH"
(cd contracts && forge fmt --check && forge build && forge test)
node scripts/abi.mjs
git diff --exit-code sdk/src/abi.ts
npm run build -w sdk
npm run integration -w sdk
```

Foundry uses solc 0.8.30, Cancun, optimizer 200 runs and no bytecode metadata hash. The checked-in relative link under contracts/lib points to OpenZeppelin from the npm lock. Ensure Git checks out symlinks. Rebuild normally before deploying if you used a coverage profile.

## Testnet only

Use a dedicated, authorized testnet deployer with test ETH and a separate funded executor. Keep the deployer key as a 0x-prefixed 32-byte value in a private file outside the checkout. Set TESTNET_DEPLOYER_KEY_FILE to its absolute path and TESTNET_EXECUTOR to the executor's public address. Never include a key in the shell command or a browser variable. DEPLOY_RPC optionally overrides the public endpoint for deployment using HTTPS. The generated manifest always uses the public chain endpoint.

Choose one network per run. These commands create two contracts on the selected network and require explicit authorization to broadcast.

```bash
CONFIRM_TESTNET=base-sepolia npx tsx scripts/deploy.ts base-sepolia
# or
CONFIRM_TESTNET=arbitrum-sepolia npx tsx scripts/deploy.ts arbitrum-sepolia
```

| Target | Chain ID | Generated manifest | Network details |
|---|---:|---|---|
| base-sepolia | 84532 | deployments/base-sepolia.json | [Base](https://docs.base.org/get-started/connect-to-base) |
| arbitrum-sepolia | 421614 | deployments/arbitrum-sepolia.json | [Arbitrum](https://docs.arbitrum.io/chain-info) |

The deploy script checks chain id and signer funding, refuses existing manifests and waits three blocks per contract on testnets. It prints each confirmed transaction and checks the deployed Loom asset before writing the manifest. The testnet deployment does not seed vaults. To verify source code publicly, first obtain authorization and set ETHERSCAN_API_KEY through the operator's secret store. Use jq, Foundry and the unmodified checkout that produced the deployment.

```bash
target=base-sepolia # or arbitrum-sepolia
manifest="deployments/$target.json"
chain=$(jq -er .chainId "$manifest")
token=$(jq -er .token "$manifest")
loom=$(jq -er .loom "$manifest")
rpc=$(jq -er .rpc "$manifest")
test "$(cast chain-id --rpc-url "$rpc")" = "$chain"
cast call "$loom" 'token()(address)' --rpc-url "$rpc"
cast call "$token" 'decimals()(uint8)' --rpc-url "$rpc"
(cd contracts && forge verify-contract --chain "$chain" "$token" src/DemoUSD.sol:DemoUSD --watch)
(cd contracts && forge verify-contract --chain "$chain" "$loom" src/Loom.sol:Loom --watch \
  --constructor-args "$(cast abi-encode 'constructor(address)' "$token")")
```

Check explorer source matches, addresses, chain id, first indexed block and executor independently before enabling the application. Provide that manifest to the engine and copy the reviewed public fields to public/deployment.json in a dedicated release checkout. Build with VITE_ENGINE_URL set to your HTTPS operator API. Serve dist/ behind HTTPS, disable caching of deployment.json, and version immutable asset URLs. Verify the dashboard chain, public client, executor, /health and indexed block before funding any test vault. See [engine design](engine.md) and [authorization](authorization.md).

## Recovery

Record confirmed receipts and check the deployer's nonce after a timeout. If only DemoUSD succeeded, do not connect a frontend or advertise it as a working deployment. Reconcile pending receipts first. Archive any existing manifest before deliberately deploying a replacement. Loom has no proxy or administrator. Reverting the frontend build cannot move a user's balance or invalidate signatures. Stop workers, notify affected owners privately through authorized channels, and have each owner revoke registered permissions, invalidate unused nonces and withdraw from the old contract. An open permission remains callable by third parties while workers are stopped. Keep old manifests available to users until all balances and approvals are accounted for. Publish new addresses only after migration checks.
