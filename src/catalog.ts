import type { StudyType } from "./types.js";
export interface StudyDefinition {
  type: StudyType;
  name: string;
  category: "Trend" | "Momentum" | "Volatility" | "Volume";
  description: string;
  period?: number;
  multiplier?: number;
  fast?: number;
  slow?: number;
  signal?: number;
}
/** Discoverable settings used by the demo and available to host applications. */
export const studyCatalog: readonly StudyDefinition[] = [
  {
    type: "sma",
    name: "Simple Moving Average",
    category: "Trend",
    period: 20,
    description: "The arithmetic mean of closing prices over a rolling window.",
  },
  {
    type: "ema",
    name: "Exponential Moving Average",
    category: "Trend",
    period: 20,
    description: "A seeded average with more weight on recent closes.",
  },
  {
    type: "wma",
    name: "Weighted Moving Average",
    category: "Trend",
    period: 20,
    description: "Linearly increasing weights toward the latest close.",
  },
  {
    type: "hma",
    name: "Hull Moving Average",
    category: "Trend",
    period: 20,
    description: "A weighted-average combination designed to reduce lag.",
  },
  {
    type: "rma",
    name: "Wilder Moving Average",
    category: "Trend",
    period: 14,
    description: "Wilder smoothing with an SMA seed and alpha 1/period.",
  },
  {
    type: "dema",
    name: "Double Exponential MA",
    category: "Trend",
    period: 20,
    description: "Two times EMA minus the EMA of that EMA.",
  },
  {
    type: "tema",
    name: "Triple Exponential MA",
    category: "Trend",
    period: 20,
    description: "Three cascaded exponential averages combined to reduce lag.",
  },
  {
    type: "trima",
    name: "Triangular Moving Average",
    category: "Trend",
    period: 20,
    description: "A twice-smoothed simple average with triangular weights.",
  },
  {
    type: "vwma",
    name: "Volume Weighted MA",
    category: "Volume",
    period: 20,
    description:
      "Rolling close × volume divided by rolling volume. Unknown volume stays unknown.",
  },
  {
    type: "bollinger",
    name: "Bollinger Bands",
    category: "Volatility",
    period: 20,
    multiplier: 2,
    description: "SMA with population standard deviation bands.",
  },
  {
    type: "keltner",
    name: "Keltner Channels",
    category: "Volatility",
    period: 20,
    multiplier: 2,
    description: "EMA of closes surrounded by Wilder ATR bands.",
  },
  {
    type: "envelopes",
    name: "Moving Average Envelopes",
    category: "Trend",
    period: 20,
    multiplier: 2,
    description: "SMA plus and minus a fixed percentage envelope.",
  },
  {
    type: "vwap",
    name: "Calendar-day VWAP",
    category: "Volume",
    description:
      "HLC3 weighted by per-bar volume, reset at calendar midnight in the chart timezone.",
  },
  {
    type: "supertrend",
    name: "Supertrend",
    category: "Trend",
    period: 10,
    multiplier: 3,
    description: "A trailing band derived from midpoint and Wilder ATR.",
  },
  {
    type: "ichimoku",
    name: "Ichimoku Lines",
    category: "Trend",
    period: 9,
    slow: 26,
    signal: 52,
    description:
      "Conversion, base and source-time spans. Unshifted causal variant; no projected cloud.",
  },
  {
    type: "psar",
    name: "Parabolic SAR",
    category: "Trend",
    description:
      "A trailing stop-and-reverse reference with fixed acceleration .02 to .20.",
  },
  {
    type: "rsi",
    name: "Relative Strength Index",
    category: "Momentum",
    period: 14,
    description:
      "Wilder-smoothed gains relative to losses. Flat prices return 50.",
  },
  {
    type: "macd",
    name: "MACD",
    category: "Momentum",
    fast: 12,
    slow: 26,
    signal: 9,
    description:
      "Fast minus slow EMA, its EMA signal, and a difference histogram.",
  },
  {
    type: "adx",
    name: "Average Directional Index",
    category: "Trend",
    period: 14,
    description:
      "Trend strength with +DI and −DI direction. Strength does not imply direction.",
  },
  {
    type: "atr",
    name: "Average True Range",
    category: "Volatility",
    period: 14,
    description: "Wilder-smoothed true range in price units.",
  },
  {
    type: "stochastic",
    name: "Stochastic Oscillator",
    category: "Momentum",
    period: 14,
    signal: 3,
    description:
      "Close position inside the rolling high/low range with a smoothed signal.",
  },
  {
    type: "stochrsi",
    name: "Stochastic RSI",
    category: "Momentum",
    period: 14,
    signal: 3,
    description:
      "RSI normalized within its own rolling range, with a simple signal.",
  },
  {
    type: "williamsr",
    name: "Williams %R",
    category: "Momentum",
    period: 14,
    description:
      "A negative-scale measure of close position within the high/low range.",
  },
  {
    type: "mfi",
    name: "Money Flow Index",
    category: "Volume",
    period: 14,
    description:
      "Typical-price positive/negative money flows over actual transitions.",
  },
  {
    type: "cmf",
    name: "Chaikin Money Flow",
    category: "Volume",
    period: 20,
    description: "Volume-weighted close location within each high/low range.",
  },
  {
    type: "obv",
    name: "On Balance Volume",
    category: "Volume",
    description:
      "Cumulative signed per-bar volume based on closing price changes.",
  },
  {
    type: "cci",
    name: "Commodity Channel Index",
    category: "Momentum",
    period: 20,
    description:
      "Typical-price deviation from its mean, scaled by mean absolute deviation.",
  },
  {
    type: "roc",
    name: "Rate of Change",
    category: "Momentum",
    period: 20,
    description:
      "Percentage closing-price change from a specified number of bars ago.",
  },
  {
    type: "momentum",
    name: "Price Momentum",
    category: "Momentum",
    period: 10,
    description:
      "Absolute price difference from a specified number of bars ago.",
  },
  {
    type: "aroon",
    name: "Aroon Up / Down",
    category: "Trend",
    period: 25,
    description:
      "Recency of the highest high and lowest low over period+1 bars; newest tie wins.",
  },
  {
    type: "awesome",
    name: "Awesome Oscillator",
    category: "Momentum",
    fast: 5,
    slow: 34,
    description: "Fast minus slow SMA of the high/low midpoint.",
  },
  {
    type: "donchian",
    name: "Donchian Channel",
    category: "Volatility",
    period: 20,
    description:
      "Rolling highest high, lowest low and channel midpoint, including the current bar.",
  },
  {
    type: "stddev",
    name: "Standard Deviation",
    category: "Volatility",
    period: 20,
    description: "Population standard deviation of closing prices.",
  },
  {
    type: "bbwidth",
    name: "Bollinger Bandwidth",
    category: "Volatility",
    period: 20,
    multiplier: 2,
    description: "Band width as a percentage of the Bollinger middle band.",
  },
  {
    type: "zscore",
    name: "Price Z-score",
    category: "Volatility",
    period: 20,
    description:
      "Distance from the closing-price mean, measured in population standard deviations.",
  },
  {
    type: "coppock",
    name: "Coppock Curve",
    category: "Momentum",
    period: 10,
    fast: 11,
    slow: 14,
    description:
      "Weighted moving average of the sum of two percentage rates of change.",
  },
  {
    type: "ultimate",
    name: "Ultimate Oscillator",
    category: "Momentum",
    period: 7,
    slow: 14,
    signal: 28,
    description:
      "Buying pressure / true range across three windows, weighted 4:2:1.",
  },
  {
    type: "trix",
    name: "TRIX",
    category: "Momentum",
    period: 15,
    signal: 9,
    description:
      "One-bar percentage rate of change of a triple-smoothed EMA, with an EMA signal.",
  },
  {
    type: "dpo",
    name: "Detrended Price Oscillator",
    category: "Momentum",
    period: 20,
    description:
      "Historical close at floor(period/2)+1 bars ago minus current SMA. Unshifted causal display.",
  },
  {
    type: "choppiness",
    name: "Choppiness Index",
    category: "Volatility",
    period: 14,
    description:
      "Log ratio of summed true range to rolling price range; clipped to 0–100.",
  },
];
