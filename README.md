<div align="center">

<img src="demo/mark.svg" width="64" alt="Malkari Charts logo">

# Malkari Charts

**The market is your canvas.**

An original, MIT-licensed financial charting SDK in TypeScript and Canvas 2D.<br>
16 technical studies · 7 chart views · Drawings · Replay · Feed adapters

[**Open interactive demo ↗**](https://malkarisreenivasulu.github.io/malkari-charts/) · [Integration guide](docs/GETTING_STARTED.md) · [API reference](docs/API.md) · [Download](https://github.com/malkarisreenivasulu/malkari-charts/releases)

![Dark workspace with original financial charts and study stack](demo/shots/workspace-dark.png)

</div>

## Why this project exists

Financial software deserves an open, understandable charting foundation that developers can embed and extend. Malkari Charts implements its own renderer, indicator calculations, interactions and feed contract. It does not wrap TradingView, ChartIQ, OpenAlgo Charts or another chart engine. Those products are useful points of reference, not code dependencies or affiliations.

**v0.1.0 is a developer preview**, not a claim of feature parity, institutional readiness or being the best or fastest library. This release makes a useful core available with tests, real screenshots and honest boundaries. Contributions can grow it into something much broader.

The public demo runs on generated, explicitly labeled synthetic OHLCV. Symbol names identify illustrative scenarios. There are no live exchange prices, brokerage credentials, analytics trackers or trading endpoints in the demo. All data processing takes place in your browser.

## What you can build today

| Area | Included in v0.1.0 |
|---|---|
| Price views | Candles, hollow candles, OHLC, line, area, Heikin Ashi, fixed-size close-only Renko |
| Technical studies | SMA, EMA, WMA, HMA, Bollinger Bands, VWAP, Supertrend, RSI, MACD, ADX/+DI/−DI, ATR, Stochastic, OBV, CCI, ROC, Donchian |
| Navigation | Pan, wheel zoom, touch pan/pinch, keyboard navigation, crosshair, fit/reset, visible time range |
| Scales | Automatic visible-range price scale, linear/log primary scale, independent study panes |
| Drawings | Horizontal/vertical lines, trend lines, rectangles, Fibonacci retracements; add/remove/clear APIs |
| Data | Strict UTC OHLCV validation, history + append/tail-replace updates, cancelable feed connections |
| Analysis | Source-bar replay, linked chart ranges/crosshairs, exact-time comparison returns |
| Alerts | Local confirmed-bar crossing events; no orders or background delivery |
| Export | Source OHLCV CSV, chart PNG, versioned layouts without data/feed objects |
| Packaging | ES module, CommonJS, standalone browser bundle and TypeScript declarations; no runtime dependencies |

Read [the scope and roadmap](docs/ROADMAP.md) before depending on a specific capability. This is a **positive-price, time-based OHLCV engine**, not an order-book, options-pricing or exchange-connectivity platform.

## Install and run

Node.js 22 or 24 is recommended for development. The SDK targets modern browsers with Canvas 2D, ResizeObserver and ES2022 support.

```sh
git clone https://github.com/malkarisreenivasulu/malkari-charts.git
cd malkari-charts
npm ci
npm run site
python3 -m http.server 4173 --directory site-dist
```

Open <http://localhost:4173>. No login, broker account or API key is required. Stop the local server with Ctrl+C.

The release tarball is installable into your own application:

```sh
npm install https://github.com/malkarisreenivasulu/malkari-charts/releases/download/v0.1.0/malkari-charts-0.1.0.tgz
```

This project is **not published to the npm registry** at this release. Use the GitHub release tarball or `npm pack` from a checkout; do not assume that `npm install malkari-charts` resolves to this project.

```html
<div id="chart" style="height: 520px"></div>
```

```ts
import { createChart } from 'malkari-charts';

const chart = createChart('#chart', {
  instrument: 'RELIANCE',
  timezone: 'Asia/Kolkata',
});

// UTC epoch seconds. Volume is per bar, not cumulative day volume.
chart.setData([
  { time: 1791785700, open: 100, high: 103, low: 99, close: 102, volume: 1200 },
  { time: 1791786000, open: 102, high: 105, low: 101, close: 104, volume: 1800 },
]);
chart.addStudy({ type: 'ema', period: 20, color: '#82abff' });
chart.addStudy({ type: 'supertrend', period: 10, multiplier: 3 });
chart.addStudy({ type: 'adx', period: 14 });
chart.addStudy({ type: 'rsi', period: 14 });

// More history is needed before these indicators finish warming up.
// On component unmount: chart.destroy();
```

See [React cleanup, streaming and framework-free examples](docs/GETTING_STARTED.md). Import `dist/malkari-charts.browser.js` to expose `window.MalkariCharts` without a bundler.

## Screenshots from the running application

No mockups or proprietary chart screenshots. Reproduce these with `npm run site && npm run test:browser` (Chrome on macOS, or install Playwright Chromium elsewhere).

| Light workspace | Linked views |
|---|---|
| ![Light chart workspace](demo/shots/workspace-light.png) | ![Linked line and candle charts](demo/shots/linked-charts.png) |

| Bar replay | Mobile |
|---|---|
| ![Replay with only revealed bars](demo/shots/replay.png) | [![Mobile layout](demo/shots/mobile.png)](demo/shots/mobile.png) |

## Data and indicator correctness

- Bars must have unique ascending integer timestamps in **UTC epoch seconds** and finite positive OHLC values within a consistent high/low range. Negative prices, spreads and zero-price instruments are outside this release's contract.
- `update` accepts a full latest-bar replacement or a newer full bar. Older updates throw. The host constructs bars from real trades or authoritative OHLC snapshots; a quote is not a completed OHLC bar.
- Missing volume stays unknown. VWAP becomes unknown for the rest of that calendar-day session; OBV stays unknown after a missing-volume bar. No fabricated liquidity.
- Moving averages and Wilder smoothing have explicit warm-ups. All study plots emit `null` until ready. Formulas and seed conventions are in [INDICATORS.md](docs/INDICATORS.md).
- Studies use source candles in Heikin Ashi mode. Renko is a nonuniform derived series and hides studies and volume. Derived prices are not executable quotes.
- Replay calculations and CSV exports use the revealed source prefix. This is a study tool, not a backtesting engine with fill models.
- ADX describes strength, not direction; RSI, moving averages, VWAP and Supertrend can lag and whipsaw. No indicator guarantees catching a trend or making a profit.

## Verification

```sh
npm run typecheck
npm test
npm run site
npx playwright install chromium     # Linux/Windows; macOS uses installed Google Chrome
npm run test:browser
npm run scan
npm run bench
npm pack
```

Tests cover hand-computed fixtures, warm-ups, missing volume, prefix causality, input rejection, malformed layouts, feed races, cancellation, replay isolation, confirmed alerts, interactions, exports and responsive layout. GitHub Actions also installs the packed SDK in a fresh directory and checks ESM/CommonJS/type declarations. These are useful checks, not independent financial certification or exhaustive browser coverage.

The renderer draws the visible window but **recalculates studies over the retained source on each data change**. History is bounded by `maxBars` (default 20,000, maximum 100,000). Very large data, many study panes or high-frequency bursts need host-side batching and measurement. There is no claimed million-bar or exchange-TBT performance guarantee. [Benchmark method](docs/PERFORMANCE.md).

## Contribute

Read [CONTRIBUTING.md](CONTRIBUTING.md), [the roadmap](docs/ROADMAP.md) and [security guidance](SECURITY.md). Useful next contributions: independent formula fixtures, exchange-session calendars, incremental studies, accessible data tables, richer drawing editing and browser coverage. Open an issue with a reproducible synthetic fixture before a major API change.

MIT © 2026 Sreenivasulu Malkari. Market data, broker APIs, exchange trademarks and redistribution rights are separate from this code license. No affiliation with ChartIQ, TradingView or any named broker/exchange is implied.
