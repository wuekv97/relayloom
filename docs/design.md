# Relayloom console
[Stripe Workbench](https://docs.stripe.com/workbench/overview) groups diagnostic history with object inspection. [Vercel Observability](https://vercel.com/docs/observability) makes system health available independently of individual requests. Use a persistent left rail, an operator summary, dense permission rows and a drill-down to slot history. Separate worker telemetry from contract balances, and show the actual signing scope before activation. Compare [Safe's account model](https://docs.safe.global/advanced/smart-account-overview) and the [EIP-712 specification](https://eips.ethereum.org/EIPS/eip-712).
 
Plex Sans 14–16 px, headings 24–32 px, Plex Mono 12–14 px for hashes, times and counters. Graphite surfaces with hairline dividers, orange for actions and the woven mark, mint for settled, amber for waiting and coral for error. 4 px grid, tight 6 px control corners, no dashboard drop shadows. Vertical navigation becomes a horizontal strip below 1001 px and a two-row grid on phones. Tables adapt to stacked records. Native modal focus trap and Escape, outlined keyboard focus, inline validation, signing and submission feedback. Pair every status color with text. Missing telemetry is unknown. A missing wallet still permits inspection of the local demonstration.

## Console conventions

| Element | Implementation |
| --- | --- |
| Navigation | 224 px left rail, 192 px below 1211 px. The selected route has an orange inset and aria-current. At 610 px or less all six routes fit two rows. |
| Palette | #101113 canvas, #17181b panels, #2c2e32 dividers and #a3a6af secondary type. Action #ff804f, active #70dcb0, waiting #f4c27a and warning #ff9790. |
| Hierarchy | Use 31 px page titles, 19 px section titles, 14 px controls and 12 px monospaced data. Keep the brand orange distinct from the mint settlement state. Controls use 7 px radii. Panels have 10 px corners and no elevation. |
| Status | Queue size covers the deployment. Recent finalizations cover the owner's latest 100 indexed jobs. Show UTC slots and amounts per run beside cumulative progress. Use the full-text detail dialog instead of hover-only tooltips. |
| Forms | Use labels for every amount, duration and recipient. Review exact amounts, parties, nonce, contract, network and validity before signing. Keep the dialog open through receipt checks. Escape closes an idle dialog and restores keyboard focus. |
| Empty or stale | Offer vault creation for an unregistered account. Show empty filters, pending signer prompts and errors explicitly. Read failures get a retry. A missing engine cannot be inferred to have an empty queue. |
| Recovery | Keep the prior grant in the same tab until its nonce resolves. Permit same-nonce signing or explicit invalidation. An already activated permission is revoked from its own detail view. |

## Review and reproduction

The first narrow layout cut off navigation labels. A compact grid replaced the mobile strip. Review separated deployment-wide from owner metrics, labeled rule and transaction hashes, distinguished external submissions, and kept active navigation visually distinct from hover. Playwright tests keyboard restoration and selected WCAG A/AA rules using axe. This does not certify screen-reader usability.

Start the default local stack and run the following in a second terminal. The Chromium capture uses the real worker and funded demo wallet. FFmpeg with libx264 converts the recording. The example grants a bounded hourly transfer, waits for the worker and revokes it. Stop the disposable stack to discard its state.

```bash
npx playwright install chromium
CAPTURE=1 npx playwright test product.spec.ts
node tooling/figures.mjs
node tooling/record.mjs
```

[Overview at 1440 × 900](../portfolio-assets/overview-1440.png) · [1920 × 1080](../portfolio-assets/overview-1920.png) · [1280 × 800](../portfolio-assets/overview-1280.png) · [390 × 844](../portfolio-assets/overview-390.png) · [Signed payment](../portfolio-assets/demo.mp4)
