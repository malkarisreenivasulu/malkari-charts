# Indicator conventions

These are original implementations of common formulas, not clones certified against a proprietary platform. Seed, session and tie conventions vary between platforms. Compare against independent fixtures before using outputs in a financial workflow. All periods are 2–500. Warm-up values are `null`, not zero; outputs are causal for the source prefix.

| Study | Formula and convention |
|---|---|
| SMA | Arithmetic mean of the latest n closes; first at index n−1. |
| EMA | Seed with n-value SMA, then α=2/(n+1). Nulls reset the seed. |
| WMA | Latest n observations weighted 1 through n, newest largest. |
| HMA | WMA of 2×WMA(floor(n/2))−WMA(n), final period round(√n); subperiods clamped to minimum 2. |
| Bollinger | SMA ± multiplier × population standard deviation; default n=20, multiplier=2. |
| ATR | True range max(high−low, abs(high−prior close), abs(low−prior close)); first TR is high−low. Wilder mean seeded over n TR values, α=1/n. |
| RSI | Wilder-smoothed gains/losses over n actual close transitions. First at index n; flat=50, lossless rise=100, gainless decline=0. |
| ADX/+DI/−DI | Wilder smoothing of TR and directional movement from actual transitions (first bar excluded). Equal up/down movement gives neither DM. DI first at index n; ADX mean of n DX values first at 2n−1. Zero range/DI sum produces zero. |
| Supertrend | Midpoint ± multiplier×Wilder ATR. Final bands trail using previous close; initialize at upper/bearish band. Flip from upper only when close > upper, from lower when close < lower. Default n=10, multiplier=3. |
| VWAP | Cumulative HLC3×per-bar volume / cumulative volume, reset on calendar date in configured timezone. Not exchange-session or trade-level VWAP. Unknown volume invalidates the rest of that date; zero cumulative volume is null. |
| MACD | EMA(12)−EMA(26), signal EMA(9) of line, histogram=line−signal. SMA-seeded EMAs; signal first at index 33. |
| Stochastic | %K=100×(close−lowest low)/(highest high−lowest low) over n; flat window=50; %D is SMA(3) of %K. Unsmoothed fast %K. |
| OBV | Seed 0; add/subtract current bar volume on close rise/fall; unchanged close adds zero. Missing volume makes this and all subsequent values unknown. |
| CCI | (HLC3−SMA(HLC3))/(.015×mean absolute deviation), flat=0. |
| ROC | 100×(close/close n bars ago−1). Default chart period 20; direct function default 12. |
| Donchian | Highest high and lowest low over n including current bar; middle=(upper+lower)/2. |

Default periods are 20 except Supertrend 10 and RSI/ADX/ATR/Stochastic 14. MACD ignores `period` and uses fast/slow/signal. VWAP/OBV do not take a period. Chart study display normalizes nonfinite arithmetic results to null. No volume is synthesized for price-only data.

Heikin Ashi starts open=(source open+source close)/2 and close=OHLC4; subsequent open is previous HA(open+close)/2. High/low include derived open/close. The indicators continue to use source OHLC, as explicitly labeled in the demo.

Renko uses **source closes only**, fixed box size, initial anchor=first close; every full box in either direction creates a brick at the source timestamp. It is not ATR Renko, tick Renko or the two-box-reversal variant. Multiple bricks may share a timestamp. No volume is assigned. A 10,000-brick hard budget prevents unbounded output; increase the box size if rendering reports that limit. Studies/comparisons/volume are hidden in this view. Set `renkoSize` explicitly to avoid the default last-close-based box size changing as data updates.

## Additional v0.2 studies

| Study | Exact convention |
|---|---|
| RMA | SMA-seeded Wilder mean, alpha=1/n. Default 14. |
| DEMA / TEMA | 2E1−E2 / 3E1−3E2+E3 with cascaded seeded EMAs. |
| TRIMA | SMA(SMA(close, ceil(n/2)), floor(n/2)+1). |
| VWMA | Sum(close×volume)/sum(volume) over n; unknown window volume stays null; zero total is null. |
| Keltner | EMA(close,n) ± multiplier×ATR(n), default n20/multiplier2. |
| Envelopes | SMA(close,n) × (1±multiplier/100); multiplier is a percent. |
| Ichimoku lines | Conversion midpoint n9, base midpoint 26, span A=(conversion+base)/2, span B midpoint52. All **unshifted at source time**, no projected cloud or lagging line. |
| Parabolic SAR | Initialize bullish with first low/high; acceleration .02 increment to .20, constrain against previous two lows/highs, reverse on strict breach. First output null. |
| Williams %R | −100×(highest high−close)/(high−low), flat=−50, n14. |
| MFI | Sum positive/negative HLC3×volume over n actual transitions; unchanged HLC3 contributes neither side; first at index n. Flat flows=50; no negative flow=100. Unknown volume invalidates that rolling window. |
| CMF | Sum(volume×(2close−high−low)/(high−low))/sum(volume); zero range contributes zero flow; zero volume sum null. |
| Aroon | n+1 source bars, newest equal extreme wins; 100×(n−bars since extreme)/n. Default n25. |
| Awesome | SMA(midpoint,5)−SMA(midpoint,34), histogram. |
| Momentum | close−close n bars ago; default n10. |
| Standard deviation / Z-score | Population standard deviation; Z=(close−SMA)/std, flat=0. |
| Bollinger bandwidth | 100×(upper−lower)/middle; default n20, multiplier2. |
| Stochastic RSI | Raw RSI14 normalized in its own n14 range, flat=50; signal SMA3. First raw output index 2n−1. |
| Coppock | WMA10(ROC11+ROC14), rates in percentage points. |
| Ultimate | Weighted 4:2:1 average of buying-pressure/true-range ratios over 7/14/28 actual transitions. Zero-range ratio=.5. |
| TRIX | One-bar percentage ROC of EMA(EMA(EMA(close,n),n),n); default n15, signal EMA9. |
| DPO | close floor(n/2)+1 bars ago minus current SMA(n); unshifted causal output, default n20. |
| Choppiness | 100×log10(sum(TR,n)/(highest high−lowest low))/log10(n), clipped 0–100; zero range=100; n14. |

The searchable `studyCatalog` exports defaults and applicable inputs. New-type defaults come from that catalog; original types preserve their original parameter conventions. In particular direct ROC defaults to12 while the chart study defaults to20. Ichimoku and DPO deliberately avoid plotting values into future or past indexes; they are labeled variants, not proprietary-platform parity claims. Every catalog type is covered by prefix-causality checks.
