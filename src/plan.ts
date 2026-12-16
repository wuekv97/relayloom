import { isAddress, keccak256, toHex, zeroAddress } from "viem";

export type Draft = {
  start: string;
  cadence: "weekly" | "fortnightly" | "monthly";
  count: string;
  balance: string;
  cap: string;
  minimum: string;
  recipients: { address: string; amount: string }[];
};

type Payee = { address: string; amount: bigint };
type Step = { date: string; amount: bigint; balance: bigint; reason: string };
type Schedule = {
  steps: Step[];
  total: bigint;
  perRun: bigint;
  paid: number;
  csv: string;
  ics: string;
};

const scale = 1_000_000n;

// Reject excess precision before parsing. Rounding a single micro-USDC can
// change which batch crosses the cumulative cap.
function parse(value: string) {
  if (value.length > 16 || !/^\d{1,9}(?:\.\d{1,6})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole!) * scale + BigInt(fraction.padEnd(6, "0"));
}

function decimal(amount: bigint, group = false) {
  const magnitude = amount < 0n ? -amount : amount;
  const whole = magnitude / scale;
  const fraction = String(magnitude % scale)
    .padStart(6, "0")
    .replace(/0+$/, "")
    .padEnd(2, "0");
  return `${amount < 0n ? "-" : ""}${group ? whole.toLocaleString("en-US") : whole}.${fraction}`;
}

/** Display micro-USDC without rounding or converting through a JS number. */
export function money(a: bigint): string {
  return decimal(a, true);
}

// UTC accessors operate on calendar components only. No local timestamp or
// DST offset enters the date labels, which are floating dates in the export.
function dueDate(anchor: Date, cadence: Draft["cadence"], index: number) {
  const date = new Date(anchor);
  if (cadence === "monthly") {
    // Day zero of the next month is the target month's final day. Always
    // retain the original anchor so Jan 31 -> Feb 28 -> Mar 31.
    date.setUTCMonth(anchor.getUTCMonth() + index + 1, 0);
    date.setUTCDate(Math.min(anchor.getUTCDate(), date.getUTCDate()));
  } else {
    date.setUTCDate(anchor.getUTCDate() + index * (cadence === "weekly" ? 7 : 14));
  }
  return date.toISOString().split("T")[0]!;
}

function rows(steps: Step[], payees: Payee[]) {
  // All fields are fixed text, canonical dates, validated hex or decimal
  // digits. Raw draft text never becomes a spreadsheet formula.
  const lines = ["Date,Recipient,Address,Amount (USDC),Status,Reason"];
  for (const step of steps) {
    for (const [i, payee] of payees.entries()) {
      lines.push(
        [
          step.date,
          i + 1,
          payee.address,
          decimal(step.reason ? 0n : payee.amount),
          step.reason ? "On hold" : "Planned",
          step.reason,
        ].join(","),
      );
    }
  }
  return `${lines.join("\r\n")}\r\n`;
}

function calendar(steps: Step[], paid: number) {
  if (!paid) return "";
  const covered = steps.slice(0, paid);
  // Only the visible dates and totals define calendar identity. The same
  // reminder schedule gets stable UIDs even if a private address changes.
  const key = keccak256(toHex(covered.map((s) => `${s.date}/${s.amount}`).join("|"))).slice(2, 34);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Halcyon Labs//Relayloom Planner//EN",
    "CALSCALE:GREGORIAN",
  ];
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
  for (const step of covered) {
    const day = step.date.replaceAll("-", "");
    // A DATE without DTEND lasts one local calendar day. All content lines
    // are ASCII and stay below the 75-octet folding limit.
    lines.push(
      "BEGIN:VEVENT",
      `UID:${key}-${day}@relayloom.invalid`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${day}`,
      `SUMMARY:Relayloom payment of ${decimal(step.amount)} USDC`,
      "TRANSP:TRANSPARENT",
      "CLASS:PRIVATE",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "TRIGGER:-P1D",
      "DESCRIPTION:Review tomorrow's payment",
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

export function plan(d: Draft): { error: string } | Schedule {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.start) || d.start.startsWith("0000"))
    return { error: "Choose a first payment date." };
  const anchor = new Date(`${d.start}T00:00:00Z`);
  if (!Number.isFinite(anchor.valueOf()) || dueDate(anchor, "weekly", 0) !== d.start)
    return { error: "Choose a valid calendar date." };
  if (!["weekly", "fortnightly", "monthly"].includes(d.cadence))
    return { error: "Choose a repeat interval." };
  if (!/^\d{1,2}$/.test(d.count) || Number(d.count) < 1 || Number(d.count) > 52)
    return { error: "Choose 1 to 52 payments." };
  if (!d.recipients.length || d.recipients.length > 16) return { error: "Add 1 to 16 recipients." };

  const opening = parse(d.balance);
  const cap = parse(d.cap);
  const minimum = parse(d.minimum);
  if (opening === null || cap === null || minimum === null) {
    const field = opening === null ? "opening balance" : cap === null ? "spending cap" : "minimum";
    return { error: `Enter a nonnegative ${field} with up to 9 whole digits and 6 decimal places.` };
  }
  const payees: Payee[] = [];
  let perRun = 0n;
  for (const [i, p] of d.recipients.entries()) {
    if (
      p.address !== "" &&
      (p.address.length !== 42 || p.address === zeroAddress || !isAddress(p.address))
    )
      return { error: `Check recipient ${i + 1}’s wallet address or leave it blank.` };
    const amount = parse(p.amount);
    if (amount === null || amount === 0n)
      return {
        error: `Enter a positive amount for recipient ${i + 1} with up to 9 whole digits and 6 decimal places.`,
      };
    payees.push({ address: p.address, amount });
    perRun += amount;
  }

  const steps: Step[] = [];
  let total = 0n,
    paid = 0,
    reason = "";
  for (let i = 0; i < Number(d.count); i++) {
    const date = dueDate(anchor, d.cadence, i);
    if (date.length !== 10) return { error: "Choose dates within the four-digit calendar year range." };
    if (!reason) {
      if (total + perRun > cap) reason = "The batch would exceed the spending cap.";
      else if (opening - total < minimum) reason = "The balance is below the pre-payment minimum.";
      else if (opening - total < perRun) reason = "Insufficient balance for the full batch.";
    }
    const amount = reason ? 0n : perRun;
    if (!reason) paid++;
    total += amount;
    steps.push({ date, amount, balance: opening - total, reason });
  }
  return { steps, total, perRun, paid, csv: rows(steps, payees), ics: calendar(steps, paid) };
}
