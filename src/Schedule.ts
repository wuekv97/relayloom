import { plannerOnly } from "./routes";

export const unit = plannerOnly ? "USDC" : "dUSD";
export const payment = { min: 25, max: 500, step: 25 };
export const opening = 2000;
export const weeks = Array.from({ length: 8 }, (_, i) => i + 1);
export const defaults = { amount: 250, cap: 1500, minimum: 0 };
export type Settings = typeof defaults;

// The mixer only accepts whole units. The minimum applies to the balance
// immediately before the transfer, independently of the cumulative limit.
export function simulate({ amount, cap, minimum }: Settings) {
  let balance = opening;
  let stop = "";
  const timeline = weeks.map((week) => {
    if (!stop) {
      if (opening - balance + amount > cap) stop = "Another transfer would exceed the spending cap.";
      else if (balance < minimum)
        stop = plannerOnly
          ? "The balance is below the pre-payment minimum."
          : "The vault is below the pre-payment minimum.";
      else if (balance < amount)
        stop = plannerOnly
          ? "The balance can’t cover another full payment."
          : "The vault can’t cover another full payment.";
    }
    const sent = stop ? 0 : amount;
    balance -= sent;
    return { week, sent, balance };
  });
  const paid = timeline.filter((entry) => entry.sent > 0).length;
  return {
    timeline,
    paid,
    balance,
    total: opening - balance,
    reason: stop || "The eight-week window ends.",
  };
}

export type Sequence = ReturnType<typeof simulate>;
export type Transport = {
  week: number;
  playing: boolean;
  choose: (week: number) => void;
  toggle: () => void;
};

export function scheduleCsv({ timeline }: Sequence) {
  const csv = [
    plannerOnly
      ? "Week,Opening balance (USDC),Planned payment (USDC),Closing balance (USDC)"
      : "Week,Opening balance (dUSD),Payment (dUSD),Closing balance (dUSD)",
    ...timeline.map(({ week, sent, balance }) => [week, balance + sent, sent, balance].join(",")),
  ];
  return "data:text/csv;charset=utf-8," + encodeURIComponent(csv.join("\r\n") + "\r\n");
}
