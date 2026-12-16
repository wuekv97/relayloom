import { strict as assert } from "node:assert";
import { test } from "node:test";
import { type Draft, money, plan } from "../src/plan";

const address = "0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF";
const valid: Draft = {
  start: "2028-01-31",
  cadence: "monthly",
  count: "4",
  balance: "12",
  cap: "10",
  minimum: "0",
  recipients: [
    { address, amount: "1.000001" },
    { address: "", amount: "1.499999" },
  ],
};

function schedule(change: Partial<Draft> = {}) {
  const output = plan({ ...valid, ...change });
  if ("error" in output) assert.fail(output.error);
  return output;
}
function reject(change: Partial<Draft>) {
  const output = plan({ ...valid, ...change });
  assert.ok("error" in output && output.error.length > 0);
}

test("micro-USDC formatting preserves exact values and never rounds through a number", () => {
  assert.equal(money(0n), "0.00");
  assert.equal(money(1n), "0.000001");
  assert.equal(money(-1n), "-0.000001");
  assert.equal(money(129001200n), "129.0012");
  assert.equal(money(1234567800000n), "1,234,567.80");
  assert.equal(money(15000000000000001n), "15,000,000,000.000001");
});

test("monthly schedules recover their anchor after a shorter month, including leap years", () => {
  const dates = (start: string) => schedule({ start }).steps.map((s) => s.date);
  assert.deepEqual(dates("2028-01-31"), ["2028-01-31", "2028-02-29", "2028-03-31", "2028-04-30"]);
  assert.deepEqual(dates("2026-12-30"), ["2026-12-30", "2027-01-30", "2027-02-28", "2027-03-30"]);
  assert.deepEqual(dates("2100-01-29"), ["2100-01-29", "2100-02-28", "2100-03-29", "2100-04-29"]);
});

test("weekly and fortnightly dates preserve local calendar days through timezone shifts and year ends", () => {
  const weekly = schedule({ cadence: "weekly", start: "2026-03-22" }).steps.map((s) => s.date);
  assert.deepEqual(weekly, ["2026-03-22", "2026-03-29", "2026-04-05", "2026-04-12"]);
  const twoWeeks = schedule({ cadence: "fortnightly", start: "2026-12-28" }).steps.map((s) => s.date);
  assert.deepEqual(twoWeeks, ["2026-12-28", "2027-01-11", "2027-01-25", "2027-02-08"]);
});

test("a one-micro-unit cap difference holds the entire batch and all remaining slots", () => {
  const atCap = schedule({ cap: "5" });
  assert.equal(atCap.paid, 2);
  assert.equal(atCap.perRun, 2500000n);
  assert.equal(atCap.total, 5000000n);
  const under = schedule({ cap: "4.999999" });
  assert.equal(under.paid, 1);
  assert.equal(under.steps[0]?.reason, "");
  assert.deepEqual(
    under.steps.map((s) => s.amount),
    [2500000n, 0n, 0n, 0n],
  );
  assert.deepEqual(
    under.steps.map((s) => s.balance),
    [9500000n, 9500000n, 9500000n, 9500000n],
  );
  for (const step of under.steps.slice(1)) assert.match(step.reason, /cap/);
});

test("minimum applies before the payment, independently of available balance", () => {
  const result = schedule({ balance: "5.000001", minimum: "2.500001" });
  assert.equal(result.paid, 2);
  assert.equal(result.steps[1]?.balance, 1n);
  assert.match(result.steps[2]!.reason, /minimum/);
  const short = schedule({ balance: "2.499999" });
  assert.match(short.steps[0]!.reason, /Insufficient balance/);
  assert.equal(short.paid, 0);
  assert.equal(short.total, 0n);
  assert.equal(short.ics, "");
  assert.equal(schedule({ cap: "0" }).paid, 0);
  assert.equal(schedule({ balance: "0" }).paid, 0);
});

test("invalid dates, oversized fields, fractional counts and out-of-range schedules fail closed", () => {
  for (const start of [
    "",
    "2025-02-29",
    "0000-01-02",
    "2028-02-30",
    "2027-1-2",
    "2029-12-31T12:00Z",
    "9999-12-01",
  ])
    reject({ start });
  for (const count of ["", "0", "-1", "1.5", "53", "1e1", " 2", "999999999999999999999"])
    reject({ count });
  reject({ cadence: "daily" as Draft["cadence"] });
  for (const value of [
    "",
    "-1",
    "1e6",
    "1,200",
    "1.9999999",
    " 42",
    "1000000000",
    "0x01",
    "1".repeat(100000),
  ]) {
    for (const field of ["balance", "cap", "minimum"]) reject({ [field]: value });
    reject({ recipients: [{ address: "", amount: value }] });
  }
  reject({ recipients: [] });
  reject({ recipients: Array(17).fill({ address: "", amount: "1" }) });
  reject({ recipients: [{ address: "", amount: "0.000000" }] });
});

test("optional addresses are validated and invalid export fields cannot become formulas", () => {
  for (const value of [
    "=HYPERLINK(1)",
    "0x1234",
    `0x${"0".repeat(40)}`,
    address.replace("DeaD", "DeAD"),
    `${address}\r\nBEGIN:VEVENT`,
  ])
    reject({ recipients: [{ address: value, amount: "1" }] });
  for (const value of [address, address.toLowerCase(), ""])
    assert.equal(schedule({ recipients: [{ address: value, amount: "1" }] }).perRun, 1000000n);
});

test("CSV has one ungrouped exact amount per recipient and date including zero held amounts", () => {
  const result = schedule({ cap: "2.5", count: "2" });
  const lines = result.csv.trimEnd().split("\r\n");
  assert.equal(lines.length, 5);
  assert.deepEqual(lines[1]?.split(","), ["2028-01-31", "1", address, "1.000001", "Planned", ""]);
  assert.deepEqual(lines[2]?.split(","), ["2028-01-31", "2", "", "1.499999", "Planned", ""]);
  assert.match(lines[3]!, /^2028-02-29,1,0x[a-fA-F0-9]{40},0\.00,On hold,.*cap/);
  assert.match(lines[4]!, /^2028-02-29,2,,0\.00,On hold,.*cap/);
  const large = schedule({
    count: "1",
    balance: "10000",
    cap: "10000",
    recipients: [{ address: "", amount: "10000" }],
  });
  assert.match(large.csv, /,10000\.00,Planned,/);
});

test("iCalendar contains one private all-day reminder per covered batch and no wallet data", () => {
  const before = Date.now();
  const result = schedule({ cap: "5" });
  const after = Date.now();
  const lines = result.ics.split("\r\n");
  assert.equal(lines[0], "BEGIN:VCALENDAR");
  assert.deepEqual(lines.slice(-2), ["END:VCALENDAR", ""]);
  assert.ok(lines.every((line) => Buffer.byteLength(line) <= 75 && !/[\r\n]/.test(line)));
  assert.equal(lines.filter((l) => l === "BEGIN:VEVENT").length, 2);
  assert.equal(lines.filter((l) => l === "END:VEVENT").length, 2);
  assert.equal(lines.filter((l) => l === "TRIGGER:-P1D").length, 2);
  assert.equal(lines.filter((l) => l === "SUMMARY:Relayloom payment of 2.50 USDC").length, 2);
  assert.deepEqual(
    lines.filter((l) => l.startsWith("DTSTART")),
    ["DTSTART;VALUE=DATE:20280131", "DTSTART;VALUE=DATE:20280229"],
  );
  assert.equal(new Set(lines.filter((l) => l.startsWith("UID:"))).size, 2);
  const stamps = lines.filter((l) => l.startsWith("DTSTAMP:"));
  assert.equal(stamps.length, 2);
  assert.equal(stamps[0], stamps[1]);
  const stamp = stamps[0]!;
  assert.match(stamp, /^DTSTAMP:\d{8}T\d{6}Z$/);
  const generated = Date.parse(
    stamp.replace(/^DTSTAMP:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z"),
  );
  assert.ok(generated >= Math.floor(before / 1000) * 1000 && generated <= after);
  assert.doesNotMatch(result.ics, /0x/);
  assert.equal(
    result.ics.replace(/^DTSTAMP:.*$/gm, ""),
    schedule({ cap: "5", recipients: valid.recipients.map((r) => ({ ...r, address: "" })) }).ics.replace(
      /^DTSTAMP:.*$/gm,
      "",
    ),
  );
});

test("maximum draft stays bounded, leaves the input alone and handles a batch above Number.MAX_SAFE_INTEGER", () => {
  const draft: Draft = {
    ...valid,
    count: "52",
    balance: "999999999.999999",
    cap: "999999999.999999",
    recipients: Array.from({ length: 16 }, () => ({ address, amount: "0.000001" })),
  };
  const snapshot = structuredClone(draft);
  const result = schedule(draft);
  assert.deepEqual(draft, snapshot);
  assert.equal(result.steps.length, 52);
  assert.equal(result.total, 832n);
  assert.equal(result.csv.trimEnd().split("\r\n").length, 1 + 52 * 16);
  assert.equal(result.ics.match(/BEGIN:VEVENT/g)?.length, 52);
  assert.equal(result.ics.match(/BEGIN:VALARM/g)?.length, 52);
  const over = schedule({
    ...draft,
    recipients: draft.recipients.map((r) => ({ ...r, amount: "999999999.999999" })),
  });
  assert.equal(over.perRun, 15999999999999984n);
  assert.equal(over.paid, 0);
});
