# Relayloom interface

Relayloom has two entry points. The [product page](../about.html) lets someone try a payment schedule without an account. The [console](../index.html) reads vault balances, signed rules and live worker telemetry. The woven loop on the product page and the ribbon over the vault repeat the same visual motif. Neither encodes activity or spending.

[Product page on desktop](../portfolio-assets/about-1440.png) · [Product page on mobile](../portfolio-assets/about-390.png) · [Console on desktop](../portfolio-assets/overview-1440.png) · [Console on mobile](../portfolio-assets/overview-390.png)

## From a schedule to a payment

The [eight-week simulator](../src/about.tsx) starts with 2,000 dUSD. Change the weekly amount, total spending cap or minimum pre-payment balance. Each step checks whether another full transfer fits and explains what stops the schedule. The calculation assumes on-time execution with no deposits or other withdrawals. It runs locally without a wallet, chain connection or operator.

The wordmark links back to the product page. Launch the console to inspect the local seeded vault in read-only mode. Connect a wallet for deposits, withdrawals and new rules. A signed permission includes the exact recipient amounts, executor policy, time window, nonce and limits. The review dialog shows the contract and chain. If activation fails after signing, the same tab keeps the public terms and offers a retry or nonce invalidation. It never saves the signature. Revoke a registered rule from its detail view.

[Stripe Workbench](https://docs.stripe.com/workbench/overview) informed the link between a job and its history. [Vercel Observability](https://vercel.com/docs/observability) informed the separate view of provider and worker health. The [EIP-712 standard](https://eips.ethereum.org/EIPS/eip-712) and [Safe account model](https://docs.safe.global/advanced/smart-account-overview) informed the separation between a wallet signature and permission to execute.

## Visual system

| Element | Implementation |
| --- | --- |
| Identity | The [folded R](../public/mark.svg) and [vault ribbon](../public/weave.webp) use violet filaments. Rebuild the console ribbon from the [seeded canvas source](../tooling/weave.mjs) using `node tooling/weave.mjs`. The product page draws its own loop on canvas with SVG highlights. The motion control pauses the loop and the initial state respects reduced motion. |
| Color | Graphite `#0b0c10` canvas, `#121318` panels and `#26272e` dividers. Lilac `#c6b3ff` marks navigation and actions. Mint, amber and coral accompany text for states and warnings. |
| Typography | Local Geist sets the interface, including 25 px desktop page titles and 19 px section titles. IBM Plex Mono distinguishes IDs, timestamps and counters. The vault balance scales up to 56 px. |
| Navigation | The desktop rail groups workspace and system tools. At widths up to 1050 px it collapses to icons, then becomes a fixed bottom bar at 770 px. Each destination retains its full accessible name. |
| Keyboard | Command–K or Control–K opens workspace search. Enter chooses the first match. Tab moves through results. Escape closes an idle dialog and restores focus. Use names, rule IDs or recipient addresses to navigate. |
| Monitoring | The activity strip opens active rules, queue telemetry, finalized executions and the next active slot. The queue is deployment-wide. Recent finalizations cover the owner's latest 100 indexed jobs. The countdown uses the latest observed block time. |
| Details | Filter automations and executions by state or search by ID. Inspect a job to see worker attempts, gas used, confirmations and transitions. Independent submissions carry an external label. |
| Failures | A failed read offers a retry. If the engine is unavailable, job status is unknown. A grant waiting for funds is distinct from a revoked rule. |

## Reproduce the portfolio material

Start a fresh [local stack](local.md) on its default ports. In another terminal run the following from the repository root. Chromium captures the running product. The figures use those captures, the checked-in marks and the permission structure from Loom.sol. FFmpeg with libx264 converts the screen recording.

```bash
npx playwright install chromium
CAPTURE=1 npx playwright test about.spec.ts product.spec.ts
node tooling/figures.mjs
node tooling/record.mjs
```

The [recording](../portfolio-assets/demo.mp4) opens the product page, launches the console, funds the vault, signs an hourly 125 dUSD transfer with a 750 dUSD cap, waits for a finalized execution and revokes future runs. These are local transactions on chain 31338. Stop the disposable stack to discard its state.

The console capture covers 1440 × 900, [1920 × 1080](../portfolio-assets/overview-1920.png), [1280 × 800](../portfolio-assets/overview-1280.png) and 390 × 844. Playwright exercises keyboard focus, horizontal overflow, RPC recovery and selected axe WCAG A/AA rules. Manual screen-reader certification remains outside this review.
