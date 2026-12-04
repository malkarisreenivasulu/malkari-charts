import type { Candle, Study, StudyResult, Plot } from "./types.js";
import {
  sma,
  ema,
  smooth,
  wma,
  atr,
  rsi,
  roc,
  bollinger,
  trueRange,
  type Values,
} from "./math.js";
import { studyCatalog } from "./catalog.js";
const combine = (
  arrays: Values[],
  fn: (...values: number[]) => number,
): Values =>
  arrays[0].map((_, i) =>
    arrays.some((a) => a[i] === null) ? null : fn(...arrays.map((a) => a[i]!)),
  );
function rolling(
  values: Values,
  p: number,
  fn: (v: number[]) => number,
): Values {
  return values.map((_, i) => {
    if (i < p - 1) return null;
    const w = values.slice(i - p + 1, i + 1);
    return w.some((v) => v === null) ? null : fn(w as number[]);
  });
}
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
export function advancedStudy(
  b: readonly Candle[],
  s: Study,
): StudyResult | null {
  const definition = studyCatalog.find((x) => x.type === s.type)!;
  const p = s.period ?? definition.period ?? 20,
    c = b.map((x) => x.close),
    color = s.color ?? "#8aaeff",
    plots: Plot[] = [];
  let pane: "price" | "separate" = "separate",
    bounds: [number, number] | undefined,
    levels: number[] | undefined;
  const add = (name: string, values: Values, col = color, histogram = false) =>
    plots.push({
      name,
      values: values.map((x) => (x !== null && Number.isFinite(x) ? x : null)),
      color: col,
      histogram,
    });
  const mean = () => sma(c, p),
    std = () =>
      rolling(c, p, (w) => {
        const m = sum(w) / p;
        return Math.sqrt(sum(w.map((v) => (v - m) ** 2)) / p);
      });
  switch (s.type) {
    case "rma":
      pane = "price";
      add(`RMA ${p}`, smooth(c, p));
      break;
    case "dema":
    case "tema": {
      pane = "price";
      const a = ema(c, p),
        d = ema(a, p);
      add(
        `${s.type.toUpperCase()} ${p}`,
        s.type === "dema"
          ? combine([a, d], (a, d) => 2 * a - d)
          : combine([a, d, ema(d, p)], (a, d, t) => 3 * a - 3 * d + t),
      );
      break;
    }
    case "trima":
      pane = "price";
      add(`TRIMA ${p}`, sma(sma(c, Math.ceil(p / 2)), Math.floor(p / 2) + 1));
      break;
    case "vwma": {
      pane = "price";
      const v = b.map((x) => x.volume ?? null);
      add(
        `VWMA ${p}`,
        combine(
          [
            rolling(v, p, sum),
            rolling(
              b.map((x) =>
                x.volume === undefined ? null : x.close * x.volume,
              ),
              p,
              sum,
            ),
          ],
          (v, pv) => (v ? pv / v : NaN),
        ),
      );
      break;
    }
    case "keltner": {
      pane = "price";
      const m = ema(c, p),
        a = atr(b, p),
        mult = s.multiplier ?? 2;
      add(
        "Keltner high",
        combine([m, a], (m, a) => m + mult * a),
      );
      add("Keltner mid", m, "#c2a6ef");
      add(
        "Keltner low",
        combine([m, a], (m, a) => m - mult * a),
      );
      break;
    }
    case "envelopes": {
      pane = "price";
      const m = mean(),
        mult = (s.multiplier ?? 2) / 100;
      add(
        "Envelope high",
        m.map((x) => (x === null ? null : x * (1 + mult))),
      );
      add("Envelope mid", m, "#c2a6ef");
      add(
        "Envelope low",
        m.map((x) => (x === null ? null : x * (1 - mult))),
      );
      break;
    }
    case "ichimoku": {
      pane = "price";
      const mid = (n: number) =>
        b.map((_, i) =>
          i < n - 1
            ? null
            : (Math.max(...b.slice(i - n + 1, i + 1).map((x) => x.high)) +
                Math.min(...b.slice(i - n + 1, i + 1).map((x) => x.low))) /
              2,
        );
      const a = mid(p),
        base = mid(s.slow ?? 26);
      add("Conversion", a);
      add("Base", base, "#efa46e");
      add(
        "Span A · unshifted",
        combine([a, base], (a, b) => (a + b) / 2),
        "#5ac5aa",
      );
      add("Span B · unshifted", mid(s.signal ?? 52), "#bb96e8");
      break;
    }
    case "psar": {
      pane = "price";
      let bull = true,
        point = b[0]?.low ?? 0,
        extreme = b[0]?.high ?? 0,
        af = 0.02;
      const v: Values = b.map((x, i) => {
        if (!i) return null;
        point += af * (extreme - point);
        if (bull) {
          point = Math.min(
            point,
            b[i - 1].low,
            i > 1 ? b[i - 2].low : b[i - 1].low,
          );
          if (x.low < point) {
            bull = false;
            point = extreme;
            extreme = x.low;
            af = 0.02;
          } else if (x.high > extreme) {
            extreme = x.high;
            af = Math.min(0.2, af + 0.02);
          }
        } else {
          point = Math.max(
            point,
            b[i - 1].high,
            i > 1 ? b[i - 2].high : b[i - 1].high,
          );
          if (x.high > point) {
            bull = true;
            point = extreme;
            extreme = x.high;
            af = 0.02;
          } else if (x.low < extreme) {
            extreme = x.low;
            af = Math.min(0.2, af + 0.02);
          }
        }
        return point;
      });
      add("Parabolic SAR", v);
      break;
    }
    case "williamsr":
      bounds = [-100, 0];
      levels = [-80, -20];
      add(
        `Williams %R ${p}`,
        b.map((x, i) => {
          if (i < p - 1) return null;
          const w = b.slice(i - p + 1, i + 1),
            h = Math.max(...w.map((x) => x.high)),
            l = Math.min(...w.map((x) => x.low));
          return h === l ? -50 : (-100 * (h - x.close)) / (h - l);
        }),
      );
      break;
    case "mfi": {
      bounds = [0, 100];
      levels = [20, 80];
      const typical = b.map((x) => (x.high + x.low + x.close) / 3),
        pos: Values = [],
        neg: Values = [];
      b.forEach((x, i) => {
        const valid = i > 0 && x.volume !== undefined,
          flow = typical[i] * (x.volume ?? 0);
        pos.push(!valid ? null : typical[i] > typical[i - 1] ? flow : 0);
        neg.push(!valid ? null : typical[i] < typical[i - 1] ? flow : 0);
      });
      add(
        `MFI ${p}`,
        combine([rolling(pos, p, sum), rolling(neg, p, sum)], (a, d) =>
          !a && !d ? 50 : !d ? 100 : 100 - 100 / (1 + a / d),
        ),
      );
      break;
    }
    case "cmf": {
      levels = [0];
      const flow = b.map((x) =>
        x.volume === undefined
          ? null
          : x.high === x.low
            ? 0
            : ((2 * x.close - x.high - x.low) / (x.high - x.low)) * x.volume,
      );
      add(
        `CMF ${p}`,
        combine(
          [
            rolling(flow, p, sum),
            rolling(
              b.map((x) => x.volume ?? null),
              p,
              sum,
            ),
          ],
          (f, v) => (v ? f / v : NaN),
        ),
      );
      break;
    }
    case "aroon": {
      bounds = [0, 100];
      levels = [30, 70];
      const calc = (up: boolean) =>
        b.map((_, i) => {
          if (i < p) return null;
          let best = i - p;
          for (let j = i - p + 1; j <= i; j++)
            if (up ? b[j].high >= b[best].high : b[j].low <= b[best].low)
              best = j;
          return (100 * (p - (i - best))) / p;
        });
      add("Aroon up", calc(true), "#51c9a6");
      add("Aroon down", calc(false), "#ef8b9d");
      break;
    }
    case "awesome": {
      levels = [0];
      const m = b.map((x) => (x.high + x.low) / 2);
      add(
        "Awesome",
        combine([sma(m, s.fast ?? 5), sma(m, s.slow ?? 34)], (a, z) => a - z),
        color,
        true,
      );
      break;
    }
    case "momentum":
      levels = [0];
      add(
        `Momentum ${p}`,
        c.map((x, i) => (i < p ? null : x - c[i - p])),
      );
      break;
    case "stddev":
      add(`Std dev ${p}`, std());
      break;
    case "bbwidth": {
      const r = bollinger(c, p, s.multiplier ?? 2);
      add(
        "BB width %",
        combine([r.upper, r.lower, r.middle], (u, l, m) => (100 * (u - l)) / m),
      );
      break;
    }
    case "zscore":
      levels = [-2, 0, 2];
      add(
        `Z-score ${p}`,
        combine([c, mean(), std()], (x, m, d) => (d ? (x - m) / d : 0)),
      );
      break;
    case "stochrsi": {
      bounds = [0, 100];
      levels = [20, 80];
      const r = rsi(c, p),
        k = rolling(r, p, (w) => {
          const hi = Math.max(...w),
            lo = Math.min(...w);
          return hi === lo ? 50 : (100 * (w.at(-1)! - lo)) / (hi - lo);
        });
      add("Stoch RSI", k);
      add("Signal", sma(k, s.signal ?? 3), "#e8b676");
      break;
    }
    case "coppock":
      levels = [0];
      add(
        "Coppock",
        wma(
          combine(
            [roc(c, s.fast ?? 11), roc(c, s.slow ?? 14)],
            (a, b) => a + b,
          ),
          p,
        ),
      );
      break;
    case "ultimate": {
      bounds = [0, 100];
      levels = [30, 70];
      const bp = b.map((x, i) =>
          i ? x.close - Math.min(x.low, b[i - 1].close) : null,
        ),
        tr = b.map((x, i) =>
          i
            ? Math.max(x.high, b[i - 1].close) - Math.min(x.low, b[i - 1].close)
            : null,
        );
      const ratio = (n: number) =>
        combine([rolling(bp, n, sum), rolling(tr, n, sum)], (a, z) =>
          z ? a / z : 0.5,
        );
      add(
        "Ultimate",
        combine(
          [ratio(p), ratio(s.slow ?? 14), ratio(s.signal ?? 28)],
          (a, m, l) => (100 * (4 * a + 2 * m + l)) / 7,
        ),
      );
      break;
    }
    case "trix": {
      levels = [0];
      const triple = ema(ema(ema(c, p), p), p),
        line = triple.map((x, i) =>
          !i || x === null || triple[i - 1] === null
            ? null
            : 100 * (x / triple[i - 1]! - 1),
        );
      add("TRIX", line);
      add("Signal", ema(line, s.signal ?? 9), "#e8b676");
      break;
    }
    case "dpo": {
      levels = [0];
      const m = mean(),
        shift = Math.floor(p / 2) + 1;
      add(
        `DPO ${p}`,
        m.map((x, i) => (x === null || i < shift ? null : c[i - shift] - x)),
      );
      break;
    }
    case "choppiness":
      bounds = [0, 100];
      levels = [38.2, 61.8];
      add(
        `Choppiness ${p}`,
        combine(
          [
            rolling(trueRange(b), p, sum),
            b.map((_, i) =>
              i < p - 1
                ? null
                : Math.max(...b.slice(i - p + 1, i + 1).map((x) => x.high)) -
                  Math.min(...b.slice(i - p + 1, i + 1).map((x) => x.low)),
            ),
          ],
          (t, r) =>
            r
              ? Math.max(
                  0,
                  Math.min(100, (100 * Math.log10(t / r)) / Math.log10(p)),
                )
              : 100,
        ),
      );
      break;
    default:
      return null;
  }
  return { id: s.id ?? s.type, type: s.type, pane, plots, levels, bounds };
}
