import { ArrowLeft, ArrowRight } from "lucide-react";
import { useState } from "react";
import { ManualDiagram } from "./ManualDiagram";
import { fieldnet, liveTestnet, plannerOnly, testnetName, walletReadOnly } from "./routes";
import "./manual.css";

const topics = plannerOnly
  ? [
      [
        "How do I build a plan?",
        "Set a weekly USDC amount, spending cap and minimum balance in the mixer. Open the planner to carry those settings over, add recipients and review the total for each date.",
      ],
      [
        "Do I need a wallet?",
        "No. Add 1 to 16 recipients. EVM addresses are optional. The planner works in your browser without connecting to a wallet, asking for signatures or moving funds.",
      ],
      [
        "What limits a payment?",
        "The cap limits total spending across all dates. Before each payment, the balance must meet your minimum and cover the full amount for every recipient.",
      ],
      [
        "How are dates calculated?",
        "Choose 1 to 52 installments, weekly, fortnightly or monthly. If a month has no matching day, the planner uses its last day. A plan starting on January 31 returns to March 31 after February.",
      ],
      [
        "How do I keep my plan?",
        "Download a CSV for your spreadsheet or import the .ics file into your calendar for all-day events. The planner keeps no saved copy of your work. Download before leaving the page.",
      ],
    ]
  : liveTestnet
    ? [
        [
          "How do I schedule a payment?",
          "Open the console and connect your own wallet. Create a vault, mint test dUSD and deposit it. In New automation, set recipients and limits. Sign the permission and confirm activation as a separate transaction.",
        ],
        [
          "Which network do I need?",
          "Choose " +
            testnetName +
            " in your browser wallet. " +
            (fieldnet
              ? "Use Get test gas in the console when your balance falls below 0.001 TETH."
              : "You need Base Sepolia test ETH for gas.") +
            " All assets are for testing only.",
        ],
        [
          "Whose vault do I see?",
          "The console opens a public vault on the test network. Connecting replaces that view with your own on-chain balance and rules. Only the owner can withdraw from a vault.",
        ],
        [
          "Who runs the payments?",
          "The operator can cover execution gas for eligible wallets. Otherwise, choose Permissionless. When a payment is due, open the rule and select Run payment. Any caller can pay gas to execute the exact signed transfer.",
        ],
        [
          "Can I stop a rule?",
          "Revoke a registered permission in Automations. Earlier payments remain final. If activation failed after signing, reopen New automation in the same tab to retry that permission or invalidate the nonce.",
        ],
      ]
    : walletReadOnly
      ? [
          [
            "How does a schedule work?",
            "Open New automation in the console. Choose who to pay, how much and how often. Review the first payment, the last date and the most the rule could spend.",
          ],
          [
            "Which wallets can I connect?",
            "Choose a wallet detected in your browser. The console reads the selected address, network and native balance. It never asks you to sign, switch networks or send tokens.",
          ],
          [
            "Whose vault am I viewing?",
            "The console opens a recorded vault so you can inspect its activity. Its dUSD balance and rules belong to the example account. Your own wallet details appear separately.",
          ],
          [
            "What if a payment is late?",
            "A delayed payment can be retried until the rule expires. The next interval starts when the transfer goes through. A weekly payment that clears on Friday is due again the following Friday.",
          ],
          [
            "Can I change a rule?",
            "You can draft a replacement and compare the terms. The console stops at review. Activating a rule or revoking an existing one would require a transaction.",
          ],
        ]
      : [
          [
            "How does a schedule work?",
            "Pick the recipients, amounts and interval. Sign once in your wallet. When a payment is due, the vault checks the balance and spending cap, then sends the entire batch in one transaction.",
          ],
          [
            "Which wallets can I connect?",
            "Open the console and choose a wallet detected in your browser. Check the account and network in your wallet before you connect. You’ll use that account to fund your vault and sign payment rules.",
          ],
          [
            "Who controls my vault?",
            "Only you can withdraw from your vault. A signed rule lets the vault pay the listed recipients within your limits. The funds stay available to withdraw until the payment goes through.",
          ],
          [
            "What if a payment is late?",
            "A delayed payment can be retried until the rule expires. The next interval starts when the transfer goes through. If a weekly payment runs two days late, the next one is due seven days after it clears.",
          ],
          [
            "Can I change a signed rule?",
            "Revoke the old rule and sign a new one. Check that the revocation has been confirmed before activating its replacement. Completed payments can’t be reversed.",
          ],
        ];

const number = (n: number) => String(n + 1).padStart(2, "0");
export function Manual() {
  const [active, select] = useState(0);
  return (
    <section id="faq" className="wrap" aria-labelledby="manual-title">
      <div className="book">
        <div className="contents">
          <div className="issue">
            <img alt="" src="/mark.svg" /> Relayloom<span>PS–08</span>
          </div>
          <h2 id="manual-title">Operator’s manual</h2>
          <div className="chapters">
            {topics.map(([title], i) => (
              <button
                type="button"
                key={title}
                aria-pressed={active === i}
                aria-controls="page"
                onClick={() => select(i)}
              >
                <span aria-hidden="true">{number(i)}</span>
                {title}
              </button>
            ))}
          </div>
        </div>
        <div className="stitch" aria-hidden="true" />
        <article id="page" className="leaf">
          <div className="print" aria-live="polite" aria-atomic="true">
            <ManualDiagram key={active} topic={active} />
            <p>
              <span className="sr-only">{topics[active][0]} </span>
              {topics[active][1]}
            </p>
          </div>
          <div className="turn">
            <span>
              {number(active)} / {number(topics.length - 1)}
            </span>
            <button
              type="button"
              aria-label="Previous page"
              onClick={() => select((active + topics.length - 1) % topics.length)}
            >
              <ArrowLeft />
            </button>
            <button
              type="button"
              aria-label="Next page"
              onClick={() => select((active + 1) % topics.length)}
            >
              <ArrowRight />
            </button>
          </div>
        </article>
      </div>
    </section>
  );
}
