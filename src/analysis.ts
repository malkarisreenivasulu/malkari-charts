import { StudyCache } from "./streaming.js";
import type { Candle } from "./types.js";
import { adx, rsi, supertrend, vwap, ema } from "./math.js";
export interface TrendEvidence {
  label: string;
  value: number | null;
  stance: "bullish" | "bearish" | "neutral" | "unknown";
  explanation: string;
}
export interface TrendLens {
  time: number | null;
  regime: "warming-up" | "trending" | "mixed" | "range";
  bias: "bullish" | "bearish" | "balanced";
  bullish: number;
  bearish: number;
  unknown: number;
  evidence: TrendEvidence[];
  caveats: string[];
}
/** Transparent rule-based context, not a probability, recommendation or execution signal. */
export function analyzeTrend(
  bars: readonly Candle[],
  timezone = "UTC",
): TrendLens {
  const last = bars.at(-1),
    a = adx(bars, 14),
    strength = a.adx.at(-1) ?? null,
    plus = a.plus.at(-1) ?? null,
    minus = a.minus.at(-1) ?? null,
    momentum =
      rsi(
        bars.map((x) => x.close),
        14,
      ).at(-1) ?? null,
    st = supertrend(bars, 10, 3),
    band = st.line.at(-1) ?? null,
    v = vwap(bars, timezone).at(-1) ?? null,
    ma =
      ema(
        bars.map((x) => x.close),
        20,
      ).at(-1) ?? null;
  return explainTrend(
    last,
    strength,
    plus,
    minus,
    momentum,
    band,
    v,
    ma,
    st.direction.at(-1) ?? null,
  );
}
function explainTrend(
  last: Candle | undefined,
  strength: number | null,
  plus: number | null,
  minus: number | null,
  momentum: number | null,
  band: number | null,
  v: number | null,
  ma: number | null,
  direction: number | null,
): TrendLens {
  const stance = (
    v: number | null,
    bull: boolean,
    bear: boolean,
  ): TrendEvidence["stance"] =>
    v === null ? "unknown" : bull ? "bullish" : bear ? "bearish" : "neutral";
  const evidence: TrendEvidence[] = [
    {
      label: "ADX strength",
      value: strength,
      stance: strength === null ? "unknown" : "neutral",
      explanation:
        strength === null
          ? "Needs 28 source bars."
          : strength >= 25
            ? "ADX ≥25: trend-strength threshold met."
            : "ADX <25: trend strength is below the configured rule.",
    },
    {
      label: "Directional movement",
      value: plus === null || minus === null ? null : plus - minus,
      stance: stance(
        plus,
        plus !== null && minus !== null && plus > minus,
        plus !== null && minus !== null && minus > plus,
      ),
      explanation: "+DI minus −DI; positive favors upward movement.",
    },
    {
      label: "RSI momentum",
      value: momentum,
      stance: stance(
        momentum,
        momentum !== null && momentum > 55,
        momentum !== null && momentum < 45,
      ),
      explanation:
        "Above 55 / below 45; 45–55 is neutral, not a trade trigger.",
    },
    {
      label: "Supertrend",
      value: band,
      stance: stance(
        band,
        direction === 1 && last?.close !== band,
        direction === -1 && last?.close !== band,
      ),
      explanation:
        "Direction from the trailing ATR band (10, 3); a close on the band is neutral.",
    },
    {
      label: "VWAP location",
      value: v,
      stance: stance(
        v,
        !!last && v !== null && last.close > v,
        !!last && v !== null && last.close < v,
      ),
      explanation: "Source close relative to calendar-day candle VWAP.",
    },
    {
      label: "EMA 20 location",
      value: ma,
      stance: stance(
        ma,
        !!last && ma !== null && last.close > ma,
        !!last && ma !== null && last.close < ma,
      ),
      explanation: "Source close relative to the seeded EMA 20.",
    },
  ];
  const bullish = evidence.filter((e) => e.stance === "bullish").length,
    bearish = evidence.filter((e) => e.stance === "bearish").length,
    unknown = evidence.filter((e) => e.stance === "unknown").length;
  return {
    time: last?.time ?? null,
    regime:
      strength === null
        ? "warming-up"
        : strength < 25
          ? "range"
          : bullish && bearish
            ? "mixed"
            : "trending",
    bias:
      bullish > bearish
        ? "bullish"
        : bearish > bullish
          ? "bearish"
          : "balanced",
    bullish,
    bearish,
    unknown,
    evidence,
    caveats: [
      "Correlated indicators are not independent votes or calibrated confidence.",
      "Uses only supplied source bars; no future data or forecasts.",
      "Calendar-day VWAP is not exchange-session or trade-level VWAP.",
    ],
  };
}
/** Complete source-bar groups only. Incomplete trailing groups are excluded from higher-timeframe context. */
export function aggregateBars(
  bars: readonly Candle[],
  factor: number,
): Candle[] {
  if (!Number.isInteger(factor) || factor < 2 || factor > 100)
    throw new RangeError("Aggregation factor must be 2–100.");
  const result: Candle[] = [];
  for (let i = 0; i + factor <= bars.length; i += factor) {
    const group = bars.slice(i, i + factor);
    result.push({
      time: group.at(-1)!.time,
      open: group[0].open,
      high: Math.max(...group.map((b) => b.high)),
      low: Math.min(...group.map((b) => b.low)),
      close: group.at(-1)!.close,
      ...(group.every((b) => b.volume !== undefined)
        ? { volume: group.reduce((s, b) => s + b.volume!, 0) }
        : {}),
    });
  }
  return result;
}

export class TrendLensCache {
  private studies = new StudyCache();
  clear() {
    this.studies.clear();
  }
  at(
    bars: readonly Candle[],
    index = bars.length - 1,
    timezone = "UTC",
  ): TrendLens {
    if (index < 0 || !bars.length) return analyzeTrend([], timezone);
    if (!Number.isInteger(index) || index >= bars.length)
      throw new RangeError("Invalid lens index.");
    const get = (
      type: "adx" | "rsi" | "supertrend" | "vwap" | "ema",
      period?: number,
    ) =>
      this.studies.sync(
        bars,
        { id: "lens-" + type, type, ...(period ? { period } : {}) },
        timezone,
      );
    const a = get("adx", 14),
      r = get("rsi", 14),
      st = get("supertrend", 10),
      v = get("vwap"),
      e = get("ema", 20),
      value = (x: typeof a, j = 0) => x.plots[j].values[index] ?? null;
    let direction: number | null = null;
    if (value(st) !== null) {
      direction = -1;
      for (let i = index; i >= 0; i--) {
        const band = st.plots[0].values[i];
        if (band === null) break;
        if (bars[i].close !== band) {
          direction = bars[i].close > band ? 1 : -1;
          break;
        }
      }
    }
    return explainTrend(
      bars[index],
      value(a),
      value(a, 1),
      value(a, 2),
      value(r),
      value(st),
      value(v),
      value(e),
      direction,
    );
  }
}
