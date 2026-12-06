<div align="center">
<img src="demo/mark.svg" width="64" alt="Malkari Charts logo">

# Malkari Charts

**Clarity at every scale.**

Original open-source financial charts, trade-level flow and options research tools.<br>
40 indicators · Editable drawings · Evidence Lens · Volume profile · Touch support

[**Open workspace**](https://malkarisreenivasulu.github.io/malkari-charts/) · [**Runnable examples**](https://malkarisreenivasulu.github.io/malkari-charts/examples.html) · [Developer guide](https://malkarisreenivasulu.github.io/malkari-charts/guide.html) · [Release downloads](https://github.com/malkarisreenivasulu/malkari-charts/releases)

![Actual workspace with charts and explainable evidence](demo/shots/evidence-lens.png)

</div>

## A chart with the reasoning attached

Malkari Charts is an original MIT-licensed TypeScript/Canvas SDK. The v0.3 preview brings the analysis next to the chart: inspect why technical readings agree or contradict each other, explore genuine trade-level volume inputs, edit drawings and evaluate option-leg expiry payoffs. No runtime dependencies, accounts or hidden order execution.

**The distinctive workflow is the Evidence Lens**: pin the crosshair to a historical bar and inspect ADX strength, directional movement, RSI, Supertrend, VWAP and EMA with their actual values and explicit rules. Higher-resolution context uses complete source-bar groups only. Agreement is not a calibrated success probability; the indicators share inputs and can fail together.

This is a working developer preview with a bounded scope, not a claim of full ChartIQ/TradingView/OpenAlgo parity, institutional certification or being the fastest charting library. The engine is original; it does not wrap or copy those chart engines. [Scope and roadmap](docs/ROADMAP.md).

## New: India integration lab

[**Open the India lab**](https://malkarisreenivasulu.github.io/malkari-charts/integration.html) · [Local history setup](docs/INDIA_HISTORY.md) · [Integration readiness](docs/PRODUCTION_READINESS.md) · [Release changes](CHANGELOG.md)

NSE equity fixtures, IST timestamps, session-anchored aggregation, inspectable OHLCV rows, event markers, viewport-preserving backfill and replay. Optional read-only local history can use an existing KuberaOS mirror or configured Kite/XTS clients. Public examples stay synthetic; credentials and real records stay local. Direct broker sessions remain unverified.

![India lab with chart, feed diagnostics and revealed-candle table](demo/shots/india-integration.png)

v0.3 also bounds feed history waits, handles cancellation and failing cleanup, protects replay when retention changes, restores pixel density and keeps linked charts working after a peer is destroyed. Existing public APIs and v1 layouts remain supported; data-event consumers should handle the new `prepend` change value.

## What's included

| Area              | v0.3 functionality                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Indicator library | 40 implemented study types, search, categories, local favorites, descriptions, editable applicable inputs, visibility and presets    |
| Price views       | Candles, hollow candles, OHLC, line, area, Heikin Ashi and fixed-size close-only Renko; trade-input footprint view                   |
| Drawings          | 11 tools; selection, anchor dragging, whole-object movement, labels, line styles, locking, visibility, magnet and 100-step undo/redo |
| Trade-level flow  | Visible-range volume profile, POC, contiguous value area, classified delta, cumulative delta and per-bar bid × ask footprints        |
| Options Lab       | Editable long straddle/strangle, debit spreads and iron-condor templates; expiry payoff, exact break-evens and global risk extrema   |
| Evidence Lens     | Rule-based source/cursor context, conflicting readings, complete-group higher resolutions and exportable evidence                    |
| Navigation        | Pixel-based candle density, mouse/keyboard navigation, touch pan/pinch, crosshair, fit/reset, fullscreen and linked views            |
| Performance       | Incremental append/tail caches for 11 core studies, exact range indexes, dense-view OHLC envelopes and frame-coalesced rendering     |
| Data/export       | Cancelable history/stream adapters, replay, local confirmed alerts, CSV, PNG and backward-compatible version 1 layouts               |
| Packaging         | ESM, CommonJS, browser bundle and declarations; dependency-free runtime                                                              |

The 40 indicators include SMA, EMA, WMA, HMA, RMA, DEMA, TEMA, TRIMA, VWMA, Bollinger, Keltner, Envelopes, VWAP, Supertrend, Ichimoku lines, Parabolic SAR, RSI, MACD, ADX, ATR, Stochastic, Stochastic RSI, Williams %R, MFI, CMF, OBV, CCI, ROC, Momentum, Aroon, Awesome, Donchian, Standard Deviation, Bollinger Bandwidth, Z-score, Coppock, Ultimate, TRIX, DPO and Choppiness. [Formula conventions](docs/INDICATORS.md).

## Try it locally

```sh
git clone https://github.com/malkarisreenivasulu/malkari-charts.git
cd malkari-charts
npm ci
npm run site
python3 -m http.server 4173 --directory site-dist
```

Open <http://localhost:4173>. Stop the server with Ctrl+C. Release downloads also include a prebuilt demo ZIP: extract it, enter `malkari-charts-demo`, and run `python3 -m http.server 4173`; no build step needed.

Install the SDK into your application:

```sh
npm install https://github.com/malkarisreenivasulu/malkari-charts/releases/download/v0.3.0/malkari-charts-0.3.0.tgz
```

This project is not published to the npm registry. Use the release tarball; a registry package of the same name must not be assumed to be this project.

```ts
import { createChart } from "malkari-charts";

const chart = createChart("#chart", {
  // give the container an explicit height
  instrument: "RELIANCE",
  timezone: "Asia/Kolkata",
  barSpacing: 8,
  priceOnlyAutoScale: true,
});
chart.setData(yourOHLCV); // UTC epoch seconds, positive OHLC, per-bar volume
chart.addStudy({ type: "supertrend", period: 10, multiplier: 3 });
chart.addStudy({ type: "adx", period: 14 });
chart.setDrawingTool("fibonacci");

// Optional: individual trades with provider-supplied aggressor side.
chart.setTradeData(yourTrades, { binSize: 2, barSeconds: 300, valueArea: 0.7 });
chart.setVolumeProfileVisible(true);
const flow = chart.getFlowSnapshot();
const evidence = chart.getTrendLens();

// Release observers, canvases and attached feeds on component unmount.
chart.destroy();
```

[Step-by-step setup and React lifecycle](docs/GETTING_STARTED.md) · [API](docs/API.md) · [Flow, options and evidence contracts](docs/ADVANCED.md).

## Real captures of the running application

| Indicator library                                                            | Order flow                                                      |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------- |
| ![Searchable categorized indicator dialog](demo/shots/indicator-library.png) | ![Volume profile, CVD and footprint](demo/shots/order-flow.png) |

| Options Lab                                                     | Light workspace                                |
| --------------------------------------------------------------- | ---------------------------------------------- |
| ![Editable options legs and payoff](demo/shots/options-lab.png) | ![Light theme](demo/shots/workspace-light.png) |

[Footprint chart](demo/shots/footprint.png) · [Drawing editor](demo/shots/drawing-editor.png) · [Mobile screenshot](demo/shots/mobile.png) · [Linked charts](demo/shots/linked-charts.png) · [Replay](demo/shots/replay.png). These are screenshots, not design mockups. Recreate them with the browser checks.

## Speed, with measurements

The [committed benchmark artifacts](docs/benchmarks/) report exact workloads and environments. The local 100,000-bar Chromium run uses five studies, a 1200×650 chart and pixel ratio 1. It measures **renderer CPU**, not end-to-end market latency or GPU presentation. Dense panning and forming-candle updates are reported with p50/p95 samples. A 10,000-update synchronous burst also checks frame coalescing.

`npm run bench` separately compares full-reference calculations and cached tail replacements on 20,000 bars. This is a computation comparison within this project, not a competitor result. History eviction, changed settings, replay rewind and unsupported incremental studies can trigger full recalculation. Large trade batches and many panes also have costs. [Method, limits and reproduction](docs/PERFORMANCE.md).

## Mobile support

The workspace has touch-sized controls, a searchable bottom-sheet indicator picker, responsive research panels and pixel-based candle density. Chromium and WebKit checks exercise iPhone, Pixel and iPad emulation in portrait and landscape. Chromium additionally receives native multi-touch pinch events. This is browser emulation, not physical-device certification. Modern ES2022/Canvas/ResizeObserver/PointerEvent browsers are required; no native mobile wrapper is included.

## Data boundaries

The public demo uses **synthetic candles, individual trades and premiums**. Its fixture constructs trades consistent with its generated bars; that is not a method of reconstructing real historical order flow. CSV imports stay local and supply OHLCV only, so they do not acquire a fabricated footprint/profile. No live exchange, option-chain or broker feed is connected. Bring a licensed adapter for real data; keep private credentials on your backend.

Replay exposes the revealed source prefix to studies, evidence, flow bounds and CSV. Drawings remain user annotations, so it is not a blind backtesting environment. Volume profile uses explicit trade price/size. Unknown aggressor side contributes to total volume, not delta. This is not an L2 depth/order-book reconstruction.

Options calculations are expiration intrinsic payoff only. Quantity means underlying units, not lots. No IV, Greeks, margin, early exercise, fees, taxes or execution is modeled. Unbounded loss is explicit. Indicators and payoffs are decision-support tools, not trade recommendations or guarantees.

## Verify and contribute

```sh
npm run typecheck
npm test
npm run site
npx playwright install chromium webkit  # macOS checks use installed Chrome by default
npm run test:browser
npm run test:advanced
npm run test:mobile
PLAYWRIGHT_BROWSER=webkit npm run test:mobile
npm run test:integration
PLAYWRIGHT_BROWSER=webkit npm run test:integration
npm run test:history
npm run test:package
npm run scan
npm run bench
npm run bench:browser
```

CI checks the SDK on Linux/macOS/Windows and browser behavior in Chromium/WebKit. Tests cover reference fixtures, prefix causality, incremental/full equivalence, scale indexes, drawing history and actual pointer editing, trade-volume conservation, replay boundaries, option extrema, package consumers and responsive interactions.

Read [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) and [the roadmap](docs/ROADMAP.md). MIT © 2026 Sreenivasulu Malkari. Exchange data, API access and trademarks carry separate rights; there is no affiliation with named platforms or brokers.
