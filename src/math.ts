import type { Candle } from "./types.js";
export type Values = (number | null)[];
const finite = (v: number | null): v is number =>
  v !== null && Number.isFinite(v);
export function sma(
  values: readonly (number | null)[],
  period: number,
): Values {
  checkPeriod(period);
  const out: Values = Array(values.length).fill(null);
  let sum = 0,
    missing = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (finite(v)) sum += v;
    else missing++;
    if (i >= period) {
      const old = values[i - period];
      if (finite(old)) sum -= old;
      else missing--;
    }
    if (i >= period - 1 && !missing) out[i] = sum / period;
  }
  return out;
}
function checkPeriod(p: number) {
  if (!Number.isInteger(p) || p < 2 || p > 500)
    throw new RangeError("Period must be an integer from 2 to 500.");
}
export function smooth(
  values: readonly (number | null)[],
  period: number,
  alpha = 1 / period,
): Values {
  checkPeriod(period);
  const out: Values = Array(values.length).fill(null);
  let previous: number | null = null,
    seed: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (!finite(value)) {
      previous = null;
      seed = [];
      continue;
    }
    if (previous === null) {
      seed.push(value);
      if (seed.length === period) {
        previous = seed.reduce((a, b) => a + b, 0) / period;
        out[i] = previous;
      }
    } else {
      previous += alpha * (value - previous);
      out[i] = previous;
    }
  }
  return out;
}
export const ema = (v: readonly (number | null)[], p: number): Values =>
  smooth(v, p, 2 / (p + 1));
export function wma(v: readonly (number | null)[], p: number): Values {
  checkPeriod(p);
  return v.map((_, i) => {
    if (i < p - 1) return null;
    const a = v.slice(i - p + 1, i + 1);
    if (!a.every(finite)) return null;
    return (
      a.reduce((s, n, j) => s + (n as number) * (j + 1), 0) /
      ((p * (p + 1)) / 2)
    );
  });
}
export function hma(v: readonly number[], p: number): Values {
  checkPeriod(p);
  const fast = wma(v, Math.max(2, Math.floor(p / 2))),
    slow = wma(v, p);
  return wma(
    v.map((_, i) =>
      fast[i] !== null && slow[i] !== null ? 2 * fast[i]! - slow[i]! : null,
    ),
    Math.max(2, Math.round(Math.sqrt(p))),
  );
}
export function trueRange(b: readonly Candle[]): number[] {
  return b.map((x, i) =>
    i
      ? Math.max(
          x.high - x.low,
          Math.abs(x.high - b[i - 1].close),
          Math.abs(x.low - b[i - 1].close),
        )
      : x.high - x.low,
  );
}
export function atr(b: readonly Candle[], p = 14): Values {
  return smooth(trueRange(b), p);
}
export function rsi(close: readonly number[], p = 14): Values {
  checkPeriod(p);
  const delta = close.slice(1).map((v, i) => v - close[i]);
  const gains = smooth(
      delta.map((v) => Math.max(v, 0)),
      p,
    ),
    loss = smooth(
      delta.map((v) => Math.max(-v, 0)),
      p,
    );
  return close.length
    ? [
        null,
        ...gains.map((g, i) =>
          g === null || loss[i] === null
            ? null
            : !g && !loss[i]
              ? 50
              : !loss[i]
                ? 100
                : 100 - 100 / (1 + g / loss[i]!),
        ),
      ]
    : [];
}
export function adx(
  b: readonly Candle[],
  p = 14,
): { adx: Values; plus: Values; minus: Values } {
  checkPeriod(p);
  if (!b.length) return { adx: [], plus: [], minus: [] };
  const up: number[] = [],
    down: number[] = [];
  for (let i = 1; i < b.length; i++) {
    const u = b[i].high - b[i - 1].high,
      d = b[i - 1].low - b[i].low;
    up.push(u > d && u > 0 ? u : 0);
    down.push(d > u && d > 0 ? d : 0);
  }
  const range = smooth(trueRange(b).slice(1), p),
    pos = smooth(up, p),
    neg = smooth(down, p),
    plus: Values = [null],
    minus: Values = [null],
    dx: Values = [];
  range.forEach((a, i) => {
    if (a === null) {
      plus.push(null);
      minus.push(null);
      dx.push(null);
    } else {
      const x = a ? (100 * pos[i]!) / a : 0,
        y = a ? (100 * neg[i]!) / a : 0;
      plus.push(x);
      minus.push(y);
      dx.push(x + y ? (100 * Math.abs(x - y)) / (x + y) : 0);
    }
  });
  return { adx: [null, ...smooth(dx, p)], plus, minus };
}
export function supertrend(
  b: readonly Candle[],
  p = 10,
  m = 3,
): { line: Values; direction: Values } {
  if (!Number.isFinite(m) || m <= 0)
    throw new RangeError("Supertrend multiplier must be positive.");
  const a = atr(b, p),
    line: Values = Array(b.length).fill(null),
    direction: Values = Array(b.length).fill(null);
  let upper: number | null = null,
    lower: number | null = null,
    last: number | null = null;
  b.forEach((x, i) => {
    if (a[i] === null) return;
    const mid = (x.high + x.low) / 2,
      bu = mid + m * a[i]!,
      bl = mid - m * a[i]!;
    if (upper === null) {
      upper = bu;
      lower = bl;
      last = bu;
      line[i] = bu;
      direction[i] = -1;
      return;
    }
    const old = upper;
    upper = bu < upper || b[i - 1].close > upper ? bu : upper;
    lower = bl > lower! || b[i - 1].close < lower! ? bl : lower;
    const bull = last === old ? x.close > upper : x.close >= lower!;
    last = bull ? lower : upper;
    line[i] = last;
    direction[i] = bull ? 1 : -1;
  });
  return { line, direction };
}
export function vwap(b: readonly Candle[], timezone = "UTC"): Values {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  let session = "",
    value = 0,
    volume = 0,
    valid = true;
  return b.map((x) => {
    const day = formatter.format(new Date(x.time * 1000));
    if (day !== session) {
      session = day;
      value = 0;
      volume = 0;
      valid = true;
    }
    if (x.volume === undefined) valid = false;
    if (!valid) return null;
    volume += x.volume!;
    value += ((x.high + x.low + x.close) / 3) * x.volume!;
    return volume ? value / volume : null;
  });
}
export function bollinger(
  v: readonly number[],
  p = 20,
  m = 2,
): { middle: Values; upper: Values; lower: Values } {
  const middle = sma(v, p);
  const upper = middle.map((mean, i) => {
    if (mean === null) return null;
    const variance =
      v.slice(i - p + 1, i + 1).reduce((s, x) => s + (x - mean) ** 2, 0) / p;
    return mean + m * Math.sqrt(variance);
  });
  return {
    middle,
    upper,
    lower: middle.map((mean, i) =>
      mean === null ? null : 2 * mean - upper[i]!,
    ),
  };
}
export function macd(
  v: readonly number[],
  fast = 12,
  slow = 26,
  signal = 9,
): { macd: Values; signal: Values; histogram: Values } {
  if (fast >= slow)
    throw new RangeError("MACD fast must be shorter than slow.");
  const a = ema(v, fast),
    b = ema(v, slow),
    line = v.map((_, i) =>
      a[i] === null || b[i] === null ? null : a[i]! - b[i]!,
    ),
    s = ema(line, signal);
  return {
    macd: line,
    signal: s,
    histogram: line.map((x, i) =>
      x === null || s[i] === null ? null : x - s[i]!,
    ),
  };
}
export function stochastic(
  b: readonly Candle[],
  p = 14,
  signal = 3,
): { k: Values; d: Values } {
  checkPeriod(p);
  const k = b.map((x, i) => {
    if (i < p - 1) return null;
    const a = b.slice(i - p + 1, i + 1),
      high = Math.max(...a.map((x) => x.high)),
      low = Math.min(...a.map((x) => x.low));
    return high === low ? 50 : (100 * (x.close - low)) / (high - low);
  });
  return { k, d: sma(k, signal) };
}
export function obv(b: readonly Candle[]): Values {
  let value = 0,
    valid = true;
  return b.map((x, i) => {
    if (x.volume === undefined) valid = false;
    if (!valid) return null;
    if (i) value += Math.sign(x.close - b[i - 1].close) * x.volume!;
    return value;
  });
}
export function cci(b: readonly Candle[], p = 20): Values {
  const typical = b.map((x) => (x.high + x.low + x.close) / 3),
    means = sma(typical, p);
  return means.map((m, i) => {
    if (m === null) return null;
    const deviation =
      typical.slice(i - p + 1, i + 1).reduce((s, v) => s + Math.abs(v - m), 0) /
      p;
    return deviation ? (typical[i] - m) / (0.015 * deviation) : 0;
  });
}
export function roc(v: readonly number[], p = 12): Values {
  checkPeriod(p);
  return v.map((x, i) => (i < p ? null : (x / v[i - p] - 1) * 100));
}
export function donchian(
  b: readonly Candle[],
  p = 20,
): { upper: Values; lower: Values; middle: Values } {
  checkPeriod(p);
  const upper = b.map((_, i) =>
      i < p - 1
        ? null
        : Math.max(...b.slice(i - p + 1, i + 1).map((x) => x.high)),
    ),
    lower = b.map((_, i) =>
      i < p - 1
        ? null
        : Math.min(...b.slice(i - p + 1, i + 1).map((x) => x.low)),
    );
  return {
    upper,
    lower,
    middle: upper.map((x, i) => (x === null ? null : (x + lower[i]!) / 2)),
  };
}
