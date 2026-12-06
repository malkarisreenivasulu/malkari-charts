const { nextSessionTime, NSE_REGULAR_SESSION } = window.MalkariCharts;
export const demoCalendar = {
  ...NSE_REGULAR_SESSION,
  closedDates: ["2026-10-20", "2026-11-10", "2026-11-24", "2026-12-25"],
};
let seed = 93741;
export const random = () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
};
export function generate(base = 2940, step = 300, n = 600, offset = 0) {
  seed = 93741 + offset;
  let price = base * 0.976;
  const start = Date.UTC(2026, 9, 12, 3, 45) / 1000;
  let time = start;
  return Array.from({ length: n }, (_, i) => {
    if (i) time = nextSessionTime(time, step, demoCalendar);
    const open = price,
      drift =
        Math.sin(i / 34) * 0.00065 +
        Math.cos(i / 83) * 0.00015 +
        (i % 210 > 130 && i % 210 < 185 ? 0.00055 : -0.00012);
    price = Math.max(base * 0.1, open * (1 + drift + (random() - 0.5) * 0.005));
    return {
      time,
      open,
      high: Math.max(open, price) * (1 + random() * 0.0014),
      low: Math.min(open, price) * (1 - random() * 0.0014),
      close: price,
      volume: Math.round(15000 + random() * 85000),
    };
  });
}
/** Constructs a synthetic fixture, not an estimator of historical real-world trades. */
export function generateTrades(bars, interval, count = 16) {
  let state = 731;
  const rnd = () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state / 4294967296;
  };
  return bars.flatMap((bar) =>
    Array.from({ length: count }, (_, i) => {
      const interpolated =
          bar.open +
          ((bar.close - bar.open) * i) / (count - 1) +
          (rnd() - 0.5) * (bar.high - bar.low) * 0.6,
        price =
          i === 0
            ? bar.open
            : i === 1
              ? bar.high
              : i === 2
                ? bar.low
                : i === count - 1
                  ? bar.close
                  : Math.max(bar.low, Math.min(bar.high, interpolated)),
        side = rnd();
      return {
        time:
          bar.time +
          ((i + 0.5) *
            Math.min(
              interval,
              Math.max(
                1,
                window.MalkariCharts.sessionAt(bar.time, demoCalendar).close -
                  bar.time,
              ),
            )) /
            count,
        price,
        size:
          i === count - 1
            ? bar.volume - Math.floor(bar.volume / count) * (count - 1)
            : Math.floor(bar.volume / count),
        side:
          side < 0.055
            ? "unknown"
            : side < (bar.close >= bar.open ? 0.57 : 0.45)
              ? "buy"
              : "sell",
      };
    }),
  );
}
