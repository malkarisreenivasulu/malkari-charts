import { drawingTools, drawingAnchorCount } from "./drawings.js";
import { studyCatalog } from "./catalog.js";
import type {
  Candle,
  Point,
  ChartType,
  Drawing,
  Study,
  PriceAlert,
  Layout,
} from "./types.js";

export function validateBar(value: Candle): Candle {
  if (
    !value ||
    !Number.isSafeInteger(value.time) ||
    value.time < 0 ||
    value.time > 8.64e12
  )
    throw new TypeError(
      "Bar time must be UTC epoch seconds, within the JavaScript date range.",
    );
  for (const key of ["open", "high", "low", "close"] as const)
    if (
      typeof value[key] !== "number" ||
      !Number.isFinite(value[key]) ||
      value[key] <= 0
    )
      throw new TypeError("OHLC prices must be finite positive numbers.");
  if (
    value.low > Math.min(value.open, value.close) ||
    value.high < Math.max(value.open, value.close) ||
    value.low > value.high
  )
    throw new RangeError("Invalid OHLC range.");
  if (
    value.volume !== undefined &&
    (typeof value.volume !== "number" ||
      !Number.isFinite(value.volume) ||
      value.volume < 0)
  )
    throw new TypeError(
      "Volume must be nonnegative per-bar volume, or omitted.",
    );
  return {
    time: value.time,
    open: value.open,
    high: value.high,
    low: value.low,
    close: value.close,
    ...(value.volume === undefined ? {} : { volume: value.volume }),
  };
}
export function validateBars(input: readonly Candle[]): Candle[] {
  if (!Array.isArray(input))
    throw new TypeError("Expected an array of candles.");
  const bars = input.map(validateBar);
  for (let i = 1; i < bars.length; i++)
    if (bars[i].time <= bars[i - 1].time)
      throw new RangeError("Candle timestamps must be unique and ascending.");
  return bars;
}
export function validatePoints(points: readonly Point[]): Point[] {
  if (!Array.isArray(points))
    throw new TypeError("Expected comparison points.");
  return points.map((p, i) => {
    if (
      !p ||
      !Number.isSafeInteger(p.time) ||
      p.time < 0 ||
      !Number.isFinite(p.value) ||
      p.value <= 0 ||
      (i && p.time <= points[i - 1].time)
    )
      throw new TypeError(
        "Comparison points require ordered times and positive finite values.",
      );
    return { time: p.time, value: p.value };
  });
}
export const chartTypes: readonly ChartType[] = [
  "candlestick",
  "hollow",
  "ohlc",
  "line",
  "area",
  "heikin-ashi",
  "renko",
  "footprint",
];
export const studyTypes = studyCatalog.map((s) => s.type);
export function validateStudy(s: Study): Study {
  if (!s || !studyTypes.includes(s.type))
    throw new TypeError("Unknown study type.");
  for (const key of ["period", "fast", "slow", "signal"] as const)
    if (
      s[key] !== undefined &&
      (!Number.isInteger(s[key]) || s[key]! < 2 || s[key]! > 500)
    )
      throw new RangeError("Study periods must be integers from 2 to 500.");
  if (
    s.multiplier !== undefined &&
    (!Number.isFinite(s.multiplier) || s.multiplier <= 0 || s.multiplier > 20)
  )
    throw new RangeError("Study multiplier must be positive and at most 20.");
  if (s.type === "macd" && (s.fast ?? 12) >= (s.slow ?? 26))
    throw new RangeError("MACD fast period must be shorter than slow period.");
  if (
    s.id !== undefined &&
    (typeof s.id !== "string" || !s.id || s.id.length > 80)
  )
    throw new TypeError("Invalid study ID.");
  if (s.color !== undefined && typeof s.color !== "string")
    throw new TypeError("Invalid study color.");
  if (s.visible !== undefined && typeof s.visible !== "boolean")
    throw new TypeError("Invalid study visibility.");
  return {
    type: s.type,
    ...Object.fromEntries(
      [
        "id",
        "period",
        "fast",
        "slow",
        "signal",
        "multiplier",
        "color",
        "visible",
      ]
        .filter((k) => (s as any)[k] !== undefined)
        .map((k) => [k, (s as any)[k]]),
    ),
  };
}
export function validateDrawing(d: Drawing): Drawing {
  if (
    !d ||
    typeof d.id !== "string" ||
    !d.id ||
    d.id.length > 100 ||
    !drawingTools.includes(d.type)
  )
    throw new TypeError("Invalid drawing.");
  if (d.color !== undefined && typeof d.color !== "string")
    throw new TypeError("Invalid drawing color.");
  const expected = drawingAnchorCount(d.type);
  if (!Array.isArray(d.points) || d.points.length !== expected)
    throw new TypeError("Invalid drawing anchor count.");
  const points = d.points.map((p) => {
    if (
      !p ||
      !Number.isFinite(p.time) ||
      p.time < 0 ||
      !Number.isFinite(p.price) ||
      p.price <= 0
    )
      throw new TypeError(
        "Drawing anchors require finite time and positive price.",
      );
    return { time: p.time, price: p.price };
  });
  if (
    d.label !== undefined &&
    (typeof d.label !== "string" || d.label.length > 100)
  )
    throw new TypeError("Drawing labels are limited to 100 characters.");
  if (
    (d.locked !== undefined && typeof d.locked !== "boolean") ||
    (d.visible !== undefined && typeof d.visible !== "boolean")
  )
    throw new TypeError("Invalid drawing state.");
  if (
    d.lineWidth !== undefined &&
    (!Number.isFinite(d.lineWidth) || d.lineWidth < 1 || d.lineWidth > 6)
  )
    throw new RangeError("Drawing width must be 1–6.");
  if (d.dash !== undefined && !["solid", "dashed", "dotted"].includes(d.dash))
    throw new TypeError("Invalid drawing dash.");
  return {
    id: d.id,
    type: d.type,
    points,
    ...(d.color === undefined ? {} : { color: d.color }),
    ...(d.label === undefined ? {} : { label: d.label }),
    ...Object.fromEntries(
      ["locked", "visible", "lineWidth", "dash"]
        .filter((k) => (d as any)[k] !== undefined)
        .map((k) => [k, (d as any)[k]]),
    ),
  };
}
export function validateAlert(a: PriceAlert): PriceAlert {
  if (
    !a ||
    typeof a.id !== "string" ||
    !a.id ||
    a.id.length > 100 ||
    !Number.isFinite(a.price) ||
    a.price <= 0 ||
    !["above", "below"].includes(a.direction)
  )
    throw new TypeError("Invalid price alert.");
  if (a.enabled !== undefined && typeof a.enabled !== "boolean")
    throw new TypeError("Invalid alert state.");
  return {
    id: a.id,
    price: a.price,
    direction: a.direction,
    enabled: a.enabled !== false,
  };
}
export function heikinAshi(bars: readonly Candle[]): Candle[] {
  let previousOpen = 0,
    previousClose = 0;
  return bars.map((b, i) => {
    const close = (b.open + b.high + b.low + b.close) / 4,
      open = i ? (previousOpen + previousClose) / 2 : (b.open + b.close) / 2;
    previousOpen = open;
    previousClose = close;
    return {
      ...b,
      open,
      high: Math.max(b.high, open, close),
      low: Math.min(b.low, open, close),
      close,
    };
  });
}
/** Close-only fixed-size Renko: derived view, not trade bars; no synthetic volume. */
export function renko(
  bars: readonly Candle[],
  size: number,
  budget = 10000,
): Candle[] {
  if (
    !Number.isFinite(size) ||
    size <= 0 ||
    !Number.isInteger(budget) ||
    budget < 1
  )
    throw new RangeError("Renko size and budget must be positive.");
  if (!bars.length) return [];
  let anchor = bars[0].close;
  const output: Candle[] = [];
  for (const bar of bars) {
    const steps = Math.floor(Math.abs(bar.close - anchor) / size);
    if (output.length + steps > budget)
      throw new RangeError(
        "Renko brick budget exceeded; choose a larger box size.",
      );
    const direction = bar.close > anchor ? 1 : -1;
    for (let i = 0; i < steps; i++) {
      const close = anchor + direction * size;
      output.push({
        time: bar.time,
        open: anchor,
        high: Math.max(anchor, close),
        low: Math.min(anchor, close),
        close,
      });
      anchor = close;
    }
  }
  return output;
}
export function toCSV(bars: readonly Candle[]): string {
  return [
    "time,open,high,low,close,volume",
    ...bars.map((b) =>
      [b.time, b.open, b.high, b.low, b.close, b.volume ?? ""].join(","),
    ),
  ].join("\r\n");
}
export function parseCSV(text: string): Candle[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  if (lines.length < 2)
    throw new TypeError("CSV must include a header and candles.");
  const headers = lines[0].split(",").map((s) => s.trim().toLowerCase());
  if (
    !["time", "open", "high", "low", "close"].every((k) => headers.includes(k))
  )
    throw new TypeError(
      "CSV headers must include time,open,high,low,close. Use epoch seconds.",
    );
  if (
    new Set(headers).size !== headers.length ||
    headers.some(
      (h) => !["time", "open", "high", "low", "close", "volume"].includes(h),
    )
  )
    throw new TypeError("Unsupported or duplicate CSV headers.");
  const bars = lines
    .slice(1)
    .filter((l) => l.trim())
    .map((line) => {
      const cells = line.split(",");
      if (cells.length !== headers.length)
        throw new TypeError("CSV row width does not match headers.");
      const row: Record<string, number> = {};
      headers.forEach((h, i) => {
        const value = cells[i].trim();
        if (h === "volume" && !value) return;
        if (!value) throw new TypeError("Missing CSV OHLC/time field.");
        row[h] = Number(value);
      });
      return row as unknown as Candle;
    });
  return validateBars(bars);
}
export function validateLayout(value: Layout): Layout {
  if (
    !value ||
    value.version !== 1 ||
    !value.options ||
    !Array.isArray(value.studies) ||
    !Array.isArray(value.drawings) ||
    !Array.isArray(value.alerts)
  )
    throw new TypeError("Unsupported layout schema.");
  if (
    value.studies.length > 20 ||
    value.drawings.length > 200 ||
    value.alerts.length > 100
  )
    throw new RangeError("Layout limits exceeded.");
  const ids = (a: { id?: string }[]) => {
    const list = a.map((x) => x.id);
    if (list.some((x) => !x) || new Set(list).size !== list.length)
      throw new TypeError("Layout IDs must be unique and nonempty.");
  };
  ids(value.studies);
  ids(value.drawings);
  ids(value.alerts);
  return {
    version: 1,
    options: { ...value.options },
    studies: value.studies.map(validateStudy),
    drawings: value.drawings.map(validateDrawing),
    alerts: value.alerts.map(validateAlert),
  };
}
