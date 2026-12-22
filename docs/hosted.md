# Hosted builds

The console supports three static build profiles. Pick one set of flags for each build.

## Live console

The [console](https://relayloom.app/console) uses Fieldnet Testnet (827449), with TETH for gas and dUSD for payments. Use a separate test account, select **Connect wallet**, confirm the network and choose **Get test gas** for an empty account. Create a vault, mint test dUSD, approve a deposit and review a new automation. Your wallet signs the rule and submits its activation. A designated executor polls for due slots after the browser is closed, subject to the [operator limits](operations.md). A permissionless rule can also be executed by another signer when due.

```bash
npm ci
VITE_LANDING_ROOT=true VITE_LIVE_TESTNET=true VITE_FIELDNET=true npm run build
```

Serve the verified deployment at `/deployment.json`, the chain gateway at `/rpc`, the test dispenser at `/faucet` and the read-only status endpoint at `/v1/status`. Serve `about.html` at `/` and `index.html` at `/console`. The app reads the vault from the selected chain and refreshes the indexed job history. Approval and execution checks use the contract state. The independent Base Sepolia build omits `VITE_FIELDNET` and needs its own manifest, RPC and funded worker.

## Optional offline console

```bash
npm ci
VITE_LANDING_ROOT=true VITE_WALLET_READONLY=true npm run build
```

Serve `dist/about.html` at `/` and `dist/index.html` at `/console` over HTTPS. **Connect wallet** lets the user choose a browser wallet to view their address, current network and native balance. No private keys, signatures, network switches or transactions are requested. Wallets are optional. All six console pages, deposit and withdrawal previews, and rule review work without a wallet.

The [sample](../src/preview-data.ts) was captured on an isolated local chain. Its dUSD, permissions, activity and execution times describe the example vault. Connecting a wallet never attributes them to the visitor. The offline build requires no local RPC, API server or worker. See [the capture script](../tooling/capture-preview.ts) to regenerate the sample.

## Optional standalone planner

The [planner](../src/Planner.tsx) needs only static hosting. It calculates projections locally without a wallet, RPC, database or transaction. Add 1–16 recipients, choose up to 52 payment dates and review which batches fit your budget. Download the CSV or import the covered dates into your calendar.

```bash
npm ci
VITE_LANDING_ROOT=true VITE_PLANNER_ONLY=true npm run build
```

Serve `dist/` over HTTPS. Configure the host to serve `about.html` at `/` and `index.html` at `/console`, preserving the requested URL. The first flag changes navigation. The second selects the planner and excludes the wallet console and deployment manifest from the build. [Interface and examples](design.md)
