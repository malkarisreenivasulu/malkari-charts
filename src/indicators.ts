import type { Candle, Study, StudyResult, Plot } from "./types.js";
import { validateStudy } from "./data.js";
import { advancedStudy } from "./advanced.js";
import {
  sma,
  ema,
  wma,
  hma,
  bollinger,
  vwap,
  supertrend,
  rsi,
  macd,
  adx,
  atr,
  stochastic,
  obv,
  cci,
  roc,
  donchian,
  type Values,
} from "./math.js";
export * from "./math.js";
export function calculateStudy(
  b: readonly Candle[],
  input: Study,
  timezone = "UTC",
): StudyResult {
  const checked = validateStudy(input);
  const extended = advancedStudy(b, checked);
  if (extended) return extended;
  const s = checked,
    p =
      s.period ??
      (s.type === "supertrend"
        ? 10
        : ["rsi", "adx", "atr", "stochastic"].includes(s.type)
          ? 14
          : 20),
    close = b.map((x) => x.close),
    id = s.id ?? s.type,
    plots: Plot[] = [];
  let pane: "price" | "separate" = "price",
    levels: number[] | undefined,
    bounds: [number, number] | undefined;
  const add = (
    name: string,
    values: Values,
    color: string,
    histogram = false,
  ) =>
    plots.push({
      name,
      values: values.map((v) => (v !== null && Number.isFinite(v) ? v : null)),
      color,
      histogram,
    });
  const color = s.color ?? "#78a7ff";
  switch (s.type) {
    case "sma":
      add(`SMA ${p}`, sma(close, p), color);
      break;
    case "ema":
      add(`EMA ${p}`, ema(close, p), color);
      break;
    case "wma":
      add(`WMA ${p}`, wma(close, p), color);
      break;
    case "hma":
      add(`HMA ${p}`, hma(close, p), color);
      break;
    case "bollinger": {
      const r = bollinger(close, p, s.multiplier ?? 2);
      add("BB upper", r.upper, color);
      add("BB mid", r.middle, "#9e98bc");
      add("BB lower", r.lower, color);
      break;
    }
    case "vwap":
      add("Candle VWAP", vwap(b, timezone), s.color ?? "#52c7c4");
      break;
    case "supertrend":
      add(
        `Supertrend ${p}/${s.multiplier ?? 3}`,
        supertrend(b, p, s.multiplier ?? 3).line,
        s.color ?? "#bf96ff",
      );
      break;
    case "rsi":
      pane = "separate";
      bounds = [0, 100];
      levels = [30, 70];
      add(`RSI ${p}`, rsi(close, p), s.color ?? "#cda7ed");
      break;
    case "macd": {
      pane = "separate";
      levels = [0];
      const r = macd(close, s.fast ?? 12, s.slow ?? 26, s.signal ?? 9);
      add("MACD", r.macd, color);
      add("Signal", r.signal, "#e6b577");
      add("Histogram", r.histogram, "#5dbba6", true);
      break;
    }
    case "adx": {
      pane = "separate";
      levels = [25];
      const r = adx(b, p);
      add(`ADX ${p}`, r.adx, color);
      add("+DI", r.plus, "#60c6a7");
      add("−DI", r.minus, "#e08798");
      break;
    }
    case "atr":
      pane = "separate";
      add(`ATR ${p}`, atr(b, p), color);
      break;
    case "stochastic": {
      pane = "separate";
      bounds = [0, 100];
      levels = [20, 80];
      const r = stochastic(b, p, s.signal ?? 3);
      add("%K", r.k, color);
      add("%D", r.d, "#e6b577");
      break;
    }
    case "obv":
      pane = "separate";
      add("OBV", obv(b), color);
      break;
    case "cci":
      pane = "separate";
      levels = [-100, 100];
      add(`CCI ${p}`, cci(b, p), color);
      break;
    case "roc":
      pane = "separate";
      levels = [0];
      add(`ROC ${p}`, roc(close, p), color);
      break;
    case "donchian": {
      const r = donchian(b, p);
      add("Donchian high", r.upper, color);
      add("Donchian mid", r.middle, "#9e98bc");
      add("Donchian low", r.lower, color);
      break;
    }
  }
  return { id, type: s.type, pane, plots, levels, bounds };
}
