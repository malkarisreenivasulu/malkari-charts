# Advanced research contracts · v0.2

## Trade-based volume profile and order flow

```ts
import { volumeProfile, analyzeFlow } from 'malkari-charts';
const trades = [
  { time: 1791785701, price: 100.25, size: 20, side: 'buy' as const },
  { time: 1791785702, price: 100.20, size: 10, side: 'sell' as const },
  { time: 1791785703, price: 100.20, size: 5, side: 'unknown' as const },
];
const profile = volumeProfile(trades, 0.05, 0.7);
const flow = analyzeFlow(trades, { binSize: 0.05, barSeconds: 300, valueArea: 0.7 });
chart.setTradeData(trades, { binSize: 0.05, barSeconds: 300, valueArea: 0.7 });
chart.setVolumeProfileVisible(true);
const visibleFlow = chart.getFlowSnapshot();
```

Trade input requires ascending finite UTC epoch seconds (fractional seconds allowed), positive finite price/size and explicit aggressor side `buy`, `sell` or `unknown`. Equal timestamps are allowed; duplicates are not automatically deduplicated. The adapter must handle provider sequence IDs, late trades, cancellations/corrections, session boundaries and normalization before calling the SDK. Maximum input is 100,000 trades; at most 2,000 occupied price bins per analysis. Increase bin size if that limit is exceeded.

A market buy generally executes against the ask, and a market sell against the bid. The SDK does not infer aggressor side from a price change, quote snapshot or candle. Unknown side remains unknown: included in total profile volume, excluded from buy-minus-sell delta. The profile also reports classified volume so classification coverage stays visible.

Bins are `[floor(price/binSize) × binSize, next boundary)`, with a small floating-point boundary tolerance. POC is the midpoint of the highest-volume bin; a tie chooses the lowest-price bin. Value area starts at POC and greedily expands to the higher-volume adjacent occupied bin until it reaches the requested fraction of volume; an adjacent tie chooses the upper bin. Gaps between occupied bins lie within the resulting price interval. It is a documented convention, not exchange-certified auction-market analysis.

`analyzeFlow` groups trades into epoch-aligned `barSeconds` buckets. Each footprint bar contains price levels, buy/sell/unknown sums, delta and cumulative delta. Cumulative delta starts from zero at the beginning of the supplied range. There is no trading-session inference or persistent exchange-session CVD baseline.

The chart snapshot uses trades in the **visible source time range**, bounded by the revealed replay prefix. Source candle timestamps are interval starts; a revealed bar permits trades before `bar.time + barSeconds`. Earlier/later trades are excluded. Changing visible range recomputes the profile. The overlay is hidden in derived Heikin Ashi/Renko views because their price geometry differs. Select `type: "footprint"` for trade-level sell×buy cells beside each bar, with per-bar POC outlines and delta readouts. Footprint reset density is about110 CSS pixels per bar, minimum2 bars. Cells are drawn only when columns are wide enough; dense zoom falls back to OHLC envelopes. Price bins need enough vertical space for numbers. The UI initially hides the separate profile overlay in footprint mode for legibility; it can be toggled back on. Host trade arrays/profile configuration are deliberately absent from saved layouts. Replace or clear them when changing instruments.

The demo constructs explicitly synthetic trade fixtures consistent with its synthetic candles. This is not a legitimate way to recover real aggressor flow from OHLCV. An imported CSV has no trade history and therefore no reconstructed order flow. No live XTS/TBT/Kite, tick decoder, L2 order book, DOM ladder, iceberg detector or exchange replay is provided.

## Options expiration payoff

```ts
import { analyzePayoff, expirationProfit, type OptionLeg } from 'malkari-charts';
const legs: OptionLeg[] = [
  { kind: 'call', side: 'long', strike: 100, premium: 5, quantity: 1 },
  { kind: 'put', side: 'long', strike: 100, premium: 4, quantity: 1 },
];
const result = analyzePayoff(legs); // max loss 9; break-evens 91 and 109
const profitAt120 = expirationProfit(legs, 120); // 11, excluding costs
```

For each call, intrinsic value is `max(spot − strike, 0)`; each put uses `max(strike − spot, 0)`. Profit is `sideSign × quantity × (intrinsic − premium)`, summed across legs. `quantity` is the number of underlying units: it is **not a lot count**. There is no hardcoded current exchange lot size. Inputs are 1–12 legs with positive strikes, nonnegative premiums and integer quantity 1–1,000,000. All legs are assumed to share one expiry and compatible underlying/settlement units; the host enforces that assumption.

The payoff is piecewise linear for spot ≥0. Exact break-even points come from the zero crossings between strikes and the final upside tail. Flat zero-profit intervals are represented by their boundary knots. Global extrema consider spot zero, every strike and the upside call slope, regardless of the displayed plotting range. `null` max loss or max profit means unbounded on the upside tail; it does not mean missing or zero. The UI highlights unbounded loss and never turns it into a finite plotted-window loss.

`analyzePayoff(legs, { from, to, steps? })` changes only the sampled plotting range (2–2000 steps). It does not change global risk values. Output includes points, break-evens, signed net premium paid (negative means received), max loss/profit, upside slope and explicit assumptions.

No pre-expiry option valuation, IV surface, Greeks, theta simulation, margin calculation, fees, taxes, slippage, early exercise, assignment, cash/physical settlement workflow, option-chain subscription or order placement is included. Synthetic templates are editable illustrations, not recommendations. Reference explanations: [Options Industry Council long straddle](https://www.optionseducation.org/strategies/all-strategies/long-straddle), [long strangle](https://www.optionseducation.org/strategies/all-strategies/long-strangle-long-combination), [short strangle risk](https://www.optionseducation.org/strategies/all-strategies/short-strangle).

## Explainable Evidence Lens

`analyzeTrend(bars, timezone)` is a pure function. `chart.getTrendLens(time?)` uses cached calculations and resolves an optional cursor time to the latest source bar at or before it. Calls during replay are restricted to the revealed prefix. It reports evidence values, stances, explanations, counts, regime, bias and caveats; never a predicted win probability or trading instruction.

Rules: ADX14 ≥25 defines the strength threshold; +DI vs −DI supplies directional evidence; RSI14 >55 / <45 is upward/downward momentum with a neutral middle zone; Supertrend10/3 contributes its band direction, with an exact close/band tie neutral; source close relative to calendar-day VWAP and EMA20 contributes price-location evidence. Strength is not a directional vote. Missing values remain unknown; correlated evidence is not independent confidence. A strong ADX with opposing directional readings is labeled mixed.

The demo's 5× and 15× context uses `aggregateBars(sourcePrefix, factor)`. Groups start at the first supplied bar, include only complete groups, and use each group's last source timestamp as its availability time. Missing volume stays missing. This is **bar-count aggregation**, not a session/calendar-aware higher-timeframe exchange feed; it must not be labeled a daily EMA on an intraday chart without a proper adapter.
