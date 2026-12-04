import type { Candle, Study, StudyResult } from "./types.js";
import { calculateStudy } from "./indicators.js";
type State = {
  numbers: Record<string, number>;
  windows: Record<string, (number | null)[]>;
  session: string;
  valid: boolean;
};
const fresh = (): State => ({
  numbers: {},
  windows: {},
  session: "",
  valid: true,
});
const supported = new Set([
  "sma",
  "ema",
  "rma",
  "wma",
  "atr",
  "rsi",
  "macd",
  "adx",
  "supertrend",
  "vwap",
  "obv",
]);
/** Exact append/tail-replacement cache. Resets on new history, eviction, replay rewind or settings changes. */
export class StudyCache {
  private entries = new Map<
    string,
    {
      key: string;
      first: Candle | undefined;
      last: Candle | undefined;
      length: number;
      result: StudyResult;
      state: State;
      before: State;
      formatter: Intl.DateTimeFormat;
    }
  >();
  clear() {
    this.entries.clear();
  }
  prune(ids: readonly string[]) {
    for (const id of this.entries.keys())
      if (!ids.includes(id)) this.entries.delete(id);
  }
  sync(b: readonly Candle[], s: Study, timezone = "UTC"): StudyResult {
    const id = s.id ?? s.type,
      key = JSON.stringify([s, timezone]);
    let e = this.entries.get(id);
    if (
      e &&
      e.key === key &&
      e.first === b[0] &&
      e.length === b.length &&
      e.last === b.at(-1)
    )
      return e.result;
    if (!supported.has(s.type)) {
      const result = calculateStudy(b, s, timezone);
      this.entries.set(id, {
        key,
        first: b[0],
        last: b.at(-1),
        length: b.length,
        result,
        state: fresh(),
        before: fresh(),
        formatter: new Intl.DateTimeFormat("en-CA", { timeZone: timezone }),
      });
      return result;
    }
    const rebuild =
      !e ||
      e.key !== key ||
      e.first !== b[0] ||
      b.length < e.length ||
      !e.length;
    if (rebuild) {
      const result = calculateStudy([], s, timezone);
      e = {
        key,
        first: b[0],
        last: undefined,
        length: 0,
        result,
        state: fresh(),
        before: fresh(),
        formatter: new Intl.DateTimeFormat("en-CA", {
          timeZone: timezone,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }),
      };
      this.entries.set(id, e);
    }
    const entry = e!;
    let start = entry.length;
    if (start && b[start - 1] !== entry.last) {
      start--;
      entry.state = structuredClone(entry.before);
      for (const plot of entry.result.plots) plot.values.length = start;
    }
    for (let i = start; i < b.length; i++) {
      if (i === b.length - 1) entry.before = structuredClone(entry.state);
      const values = step(b[i], b[i - 1], s, entry.state, entry.formatter);
      entry.result.plots.forEach((plot, j) => {
        const value = values[j];
        plot.values.push(
          value === null || !Number.isFinite(value) ? null : value,
        );
      });
    }
    entry.length = b.length;
    entry.first = b[0];
    entry.last = b.at(-1);
    return entry.result;
  }
}
function step(
  b: Candle,
  prev: Candle | undefined,
  s: Study,
  state: State,
  formatter: Intl.DateTimeFormat,
): (number | null)[] {
  const p =
      s.period ??
      (["atr", "rsi", "adx", "rma"].includes(s.type)
        ? 14
        : s.type === "supertrend"
          ? 10
          : 20),
    n = state.numbers;
  const sm = (
    key: string,
    v: number | null,
    period: number,
    alpha = 1 / period,
  ): number | null => {
    if (v === null) {
      delete n[key];
      n[key + "count"] = 0;
      n[key + "sum"] = 0;
      return null;
    }
    if (n[key] === undefined) {
      const count = (n[key + "count"] = (n[key + "count"] ?? 0) + 1);
      n[key + "sum"] = (n[key + "sum"] ?? 0) + v;
      if (count < period) return null;
      n[key] = n[key + "sum"] / period;
    } else n[key] += alpha * (v - n[key]);
    return n[key];
  };
  const win = (key: string, v: number, period: number) => {
    const a = state.windows[key] ?? (state.windows[key] = []);
    a.push(v);
    if (a.length > period) a.shift();
    return a as number[];
  };
  const tr = prev
    ? Math.max(
        b.high - b.low,
        Math.abs(b.high - prev.close),
        Math.abs(b.low - prev.close),
      )
    : b.high - b.low;
  switch (s.type) {
    case "sma":
    case "wma": {
      const a = win("close", b.close, p);
      return [
        a.length < p
          ? null
          : s.type === "sma"
            ? a.reduce((x, y) => x + y, 0) / p
            : a.reduce((x, y, i) => x + y * (i + 1), 0) / ((p * (p + 1)) / 2),
      ];
    }
    case "ema":
    case "rma":
      return [
        sm("average", b.close, p, s.type === "ema" ? 2 / (p + 1) : 1 / p),
      ];
    case "atr":
      return [sm("atr", tr, p)];
    case "rsi": {
      if (!prev) return [null];
      const delta = b.close - prev.close,
        g = sm("gain", Math.max(0, delta), p),
        l = sm("loss", Math.max(0, -delta), p);
      return [
        g === null || l === null
          ? null
          : !g && !l
            ? 50
            : !l
              ? 100
              : 100 - 100 / (1 + g / l),
      ];
    }
    case "macd": {
      const fast = s.fast ?? 12,
        slow = s.slow ?? 26,
        a = sm("fast", b.close, fast, 2 / (fast + 1)),
        z = sm("slow", b.close, slow, 2 / (slow + 1)),
        line = a === null || z === null ? null : a - z,
        signal = sm("signal", line, s.signal ?? 9, 2 / ((s.signal ?? 9) + 1));
      return [
        line,
        signal,
        line === null || signal === null ? null : line - signal,
      ];
    }
    case "adx": {
      if (!prev) return [null, null, null];
      const up = b.high - prev.high,
        down = prev.low - b.low,
        a = sm("range", tr, p),
        pos = sm("positive", up > down && up > 0 ? up : 0, p),
        neg = sm("negative", down > up && down > 0 ? down : 0, p);
      if (a === null) return [null, null, null];
      const plus = a ? (100 * pos!) / a : 0,
        minus = a ? (100 * neg!) / a : 0,
        dx = plus + minus ? (100 * Math.abs(plus - minus)) / (plus + minus) : 0;
      return [sm("adx", dx, p), plus, minus];
    }
    case "supertrend": {
      const a = sm("atr", tr, p);
      if (a === null) return [null];
      const mid = (b.high + b.low) / 2,
        upper = mid + (s.multiplier ?? 3) * a,
        lower = mid - (s.multiplier ?? 3) * a;
      if (n.upper === undefined) {
        n.upper = upper;
        n.lower = lower;
        n.last = upper;
        return [upper];
      }
      const old = n.upper;
      n.upper = upper < n.upper || prev!.close > n.upper ? upper : n.upper;
      n.lower = lower > n.lower || prev!.close < n.lower ? lower : n.lower;
      const bull = n.last === old ? b.close > n.upper : b.close >= n.lower;
      n.last = bull ? n.lower : n.upper;
      return [n.last];
    }
    case "vwap": {
      const day = formatter.format(b.time * 1000);
      if (day !== state.session) {
        state.session = day;
        state.valid = true;
        n.pv = 0;
        n.volume = 0;
      }
      if (b.volume === undefined) state.valid = false;
      if (!state.valid) return [null];
      n.volume += b.volume!;
      n.pv += ((b.high + b.low + b.close) / 3) * b.volume!;
      return [n.volume ? n.pv / n.volume : null];
    }
    case "obv": {
      if (b.volume === undefined) state.valid = false;
      if (!state.valid) return [null];
      n.obv =
        (n.obv ?? 0) + (prev ? Math.sign(b.close - prev.close) * b.volume! : 0);
      return [n.obv];
    }
    default:
      return [];
  }
}
