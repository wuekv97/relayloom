# Relayloom interface

The [product page](../about.html) lets you try a weekly schedule without an account. The [second entry point](../src/boot.tsx) opens the hosted console, the local test console or an optional standalone planner. The same eight keys select a week, a planned payment or a signed permission.

[Product page on desktop](../portfolio-assets/about-1440.png) · [Product page on mobile](../portfolio-assets/about-390.png) · [Console on desktop](../portfolio-assets/overview-1440.png) · [Console on mobile](../portfolio-assets/overview-390.png)

## Live testnet console

Build with `VITE_LANDING_ROOT=true VITE_LIVE_TESTNET=true` for Base Sepolia. Add `VITE_FIELDNET=true` for Fieldnet Testnet. Serve `about.html` at `/` and `index.html` at `/console`, with the [deployment manifest](deploy.md), HTTPS RPC and `/v1/status` on the same origin. All six pages open on the operator test vault. The browser reads the owner's actual chain state, shows the latest observed block and backs off on errors. Background polling pauses in hidden tabs.

**Connect wallet** opens the provider picker at `/console#connect`. Selecting a wallet requests the test network and switches the console to that account. On Fieldnet, accounts below 0.001 TETH can request test gas using **Get test gas**. A designated permission requires confirmed operator sponsorship. You can instead choose **Permissionless** and submit a due payment yourself with **Run payment**. Both networks use test dUSD.

With the SDK, contracts and app built, run `node tests/live-testnet.mjs dist` for Base Sepolia or append `fieldnet` for Fieldnet. These tests use an isolated loopback chain and a browser wallet fixture.

## Read-only console

Build with `VITE_LANDING_ROOT=true VITE_WALLET_READONLY=true`. The two entries at `/` and `/console` keep the same instrument, mixer and navigation as the local product. **Launch console** opens the captured example vault. **Connect wallet** opens the provider picker without requesting access. Selecting a provider requests accounts and reads the current chain and native balance. Changing network or account clears the session and invites the visitor to reconnect.

The overview, vault, automation list, executions, infrastructure and developer pages all use the same local [capture](../src/preview-data.ts). Previewing a new rule, revocation or balance change leaves that capture intact. Only the connected account panel uses the visitor’s address. To run the packaged console tests after a hosted build, use `node tests/read-only.mjs dist`.

## Standalone planner

Build with `VITE_LANDING_ROOT=true VITE_PLANNER_ONLY=true` and configure the host to serve `about.html` at `/` and `index.html` at `/console`. **Open planner** carries the mixer settings in a URL fragment such as `#amount=250&cap=1500&minimum=0`. The [planner](../src/Planner.tsx) calculates projections locally. It never requests a signature or moves funds.

Enter USDC amounts for 1–16 recipients and choose 1–52 weekly, fortnightly or monthly dates. If a month is too short, the date falls on its last day. The next month uses the original day when possible. The [schedule calculation](../src/plan.ts) uses integer micro-USDC. A missed budget check puts the entire batch and later dates on hold.

Download the CSV to keep all dates, amounts and optional EVM addresses. The calendar export contains all-day reminders for covered dates and omits recipient addresses. The app keeps no saved copy of the draft.

[Desktop planner](../portfolio-assets/planner-1440.png) · [Mobile planner](../portfolio-assets/planner-390.png)

## Sequencer and mixer

The [eight-week simulator](../src/Schedule.ts) starts with a projected balance of 2,000 USDC in the standalone build or 2,000 dUSD in the test build. Change the weekly amount, total spending cap or minimum pre-payment balance. Each step checks whether another full transfer fits and explains what stops the schedule. The calculation assumes on-time execution with no deposits or other withdrawals.

Turn the [amount dial](../src/Sequencer.tsx) by dragging up or right to increase the amount and down or left to decrease it. Tapping the left or right half changes the amount by 25 units. The same control accepts keyboard arrows, Home and End. The first mixer fader reads and writes the same value. Press a numbered key to pause playback and inspect a week. The display shows the post-payment balance or HOLD if the next payment cannot run. The orange transport key pauses or resumes the sequence. Playback starts paused with reduced motion. The timer stops when both displays leave the viewport.

The [mixer](../src/Mixer.tsx) shows eight closing balances. Selecting a column pauses both displays and reports the payment and remaining funds. Export CSV saves starting and closing balances for each week with the projected payment. Reset restores the three original inputs. The [manual](../src/Manual.tsx) pairs each topic with a [technical drawing](../src/ManualDiagram.tsx). Its previous and next keys wrap around the five pages.

[Desktop mixer](../portfolio-assets/mixer-1440.png) · [Mobile mixer](../portfolio-assets/mixer-390.png) · [Desktop manual](../portfolio-assets/manual-1440.png) · [Mobile manual](../portfolio-assets/manual-390.png)

## Test console

With the build flags unset, `/about.html` opens the product page and `/` opens the console. The [rule bank](../src/Overview.tsx) shows eight permissions per page. Selecting a key changes the display without sending a transaction. The display opens the permission details. Selection follows the rule ID through data refreshes.

The wordmark links back to the product page. Launch the console to inspect the local seeded vault in read-only mode. Connect a wallet for deposits, withdrawals and new rules. A signed permission includes the exact recipient amounts, executor policy, time window, nonce and limits. The review dialog shows the contract and chain. If activation fails after signing, the same tab keeps the public terms and offers a retry or nonce invalidation. It never saves the signature. Revoke a registered rule from its detail view.

The [wallet picker](../src/Wallet.tsx) listens for [EIP-6963](https://eips.ethereum.org/EIPS/eip-6963) announcements and supports older injected providers. The selected provider handles account access, network changes and signing. Provider names are self-reported. The address fingerprint is a visual aid. Check the full address and chain before signing.

In the default build on a remote testnet, the [console](../src/Pilot.tsx) waits for a connected wallet before polling. A designated rule requires confirmed sponsorship for this owner and an active worker. The console rechecks before requesting a signature. If sponsorship is unavailable, you can explicitly choose permissionless execution and arrange for someone to submit payments.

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
