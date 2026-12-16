# Relayloom interface

Relayloom has two entry points. The [product page](../about.html) lets someone try a payment schedule without an account. The [console](../index.html) reads vault balances, signed rules and live worker telemetry. Both pages use eight keys. Each key selects a week on the product page and a permission in the console.

[Product page on desktop](../portfolio-assets/about-1440.png) · [Product page on mobile](../portfolio-assets/about-390.png) · [Console on desktop](../portfolio-assets/overview-1440.png) · [Console on mobile](../portfolio-assets/overview-390.png)

## From a schedule to a payment

The [eight-week simulator](../src/Schedule.ts) starts with 2,000 dUSD. Change the weekly amount, total spending cap or minimum pre-payment balance. Each step checks whether another full transfer fits and explains what stops the schedule. The calculation assumes on-time execution with no deposits or other withdrawals. It runs locally without a wallet, chain connection or operator.

Turn the [amount dial](../src/Sequencer.tsx) by dragging up or right to increase the amount and down or left to decrease it. Tapping the left or right half changes the amount by 25 dUSD. The same control accepts keyboard arrows, Home and End. The first mixer fader reads and writes the same value. Press a numbered key to pause playback and inspect a week. The display shows the post-payment balance or HOLD if the next payment cannot run. The orange transport key pauses or resumes the sequence. Playback starts paused with reduced motion. The timer stops when both displays leave the viewport.

The [mixer](../src/Mixer.tsx) shows eight closing balances. Selecting a column pauses both displays and reports the payment and remaining funds. Export CSV saves starting and closing balances for each week with the projected payment. Reset restores the three original inputs. The [manual](../src/Manual.tsx) pairs each topic with a [technical drawing](../src/ManualDiagram.tsx). Its previous and next keys wrap around the five pages.

[Desktop mixer](../portfolio-assets/mixer-1440.png) · [Mobile mixer](../portfolio-assets/mixer-390.png) · [Desktop manual](../portfolio-assets/manual-1440.png) · [Mobile manual](../portfolio-assets/manual-390.png)

In the console, the [rule bank](../src/Overview.tsx) shows eight permissions per page. Selecting a key changes the display without sending a transaction. The display opens the permission details. Selection follows the rule ID through data refreshes.

The wordmark links back to the product page. Launch the console to inspect the local seeded vault in read-only mode. Connect a wallet for deposits, withdrawals and new rules. A signed permission includes the exact recipient amounts, executor policy, time window, nonce and limits. The review dialog shows the contract and chain. If activation fails after signing, the same tab keeps the public terms and offers a retry or nonce invalidation. It never saves the signature. Revoke a registered rule from its detail view.

The [wallet picker](../src/Wallet.tsx) listens for [EIP-6963](https://eips.ethereum.org/EIPS/eip-6963) announcements and supports older injected providers. The selected provider handles account access, network changes and signing. Provider names are self-reported. The address fingerprint is a visual aid. Check the full address and chain before signing.

[Wallet selection](../portfolio-assets/wallet-choice-1440.png) · [Mobile selection](../portfolio-assets/wallet-choice-390.png) · [Account](../portfolio-assets/connected-wallet-1440.png) · [Mobile account](../portfolio-assets/connected-wallet-390.png)

[Stripe Workbench](https://docs.stripe.com/workbench/overview) informed the link between a job and its history. [Vercel Observability](https://vercel.com/docs/observability) informed the separate view of provider and worker health. The [EIP-712 standard](https://eips.ethereum.org/EIPS/eip-712) and [Safe account model](https://docs.safe.global/advanced/smart-account-overview) informed the separation between a wallet signature and permission to execute.

## Visual system

| Element | Implementation |
| --- | --- |
| Identity | The [three-part R](../public/mark.svg) appears on the casing and next to the wordmark. The [instrument](../src/sequencer.css) uses responsive CSS for its raised keys, knurled dial and smoked display glass. |
| Color | Warm grey `#efeee9` surrounds the displays. Charcoal `#20211f` carries text. Orange `#ff4d18` marks the main actions. Each state includes a text label. |
| Typography | Local Geist sets the interface. IBM Plex Mono distinguishes IDs, timestamps and counters. The [numeric readout](../src/DisplayNumber.tsx) draws each digit on a five-by-nine dot matrix with a separate row for comma descenders. Long balances switch to wrapping text. |
| Navigation | The desktop navigation runs across the top. On narrow screens the six destinations move to the bottom bar. Each destination retains its full accessible name. |
| Keyboard | Command–K or Control–K opens workspace search. Enter chooses the first match. Tab moves through results. Escape closes an idle dialog and restores focus. Use names, rule IDs or recipient addresses to navigate. |
| Monitoring | The activity strip opens active rules, queue telemetry, finalized executions and the next active slot. The queue is deployment-wide. Recent finalizations cover the owner's latest 100 indexed jobs. The countdown uses the latest observed block time. |
| Details | Filter automations and executions by state or search by ID. Inspect a job to see worker attempts, gas used, confirmations and transitions. Independent submissions carry an external label. |
| Failures | A failed read offers a retry. If the engine is unavailable, job status is unknown. A grant waiting for funds is distinct from a revoked rule. |

## Reproduce the portfolio material

Start a fresh [local stack](local.md) on its default ports. In another terminal run the following from the repository root. Chromium captures the running product. The figures use those captures, the checked-in marks and the permission structure from Loom.sol. FFmpeg with libx264 converts the screen recording.

```bash
npx playwright install chromium
CAPTURE=1 npx playwright test about.spec.ts product.spec.ts
node tooling/wallet-capture.mjs
node tooling/figures.mjs
node tooling/record.mjs
```

The [recording](../portfolio-assets/demo.mp4) selects a week, adjusts the amount, inspects the mixer and manual, launches the console, inspects a rule, funds the vault, signs an hourly 125 dUSD transfer with a 750 dUSD cap, waits for a finalized execution and revokes future runs. These are local transactions on chain 31338. Stop the disposable stack to discard its state.

The console capture covers 1440 × 900, [1920 × 1080](../portfolio-assets/overview-1920.png), [1280 × 800](../portfolio-assets/overview-1280.png) and 390 × 844. Playwright exercises keyboard focus, horizontal overflow, RPC recovery and selected axe WCAG A/AA rules. Manual screen-reader certification remains outside this review.
