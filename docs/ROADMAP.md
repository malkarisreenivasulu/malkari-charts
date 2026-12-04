# Scope and roadmap

## Released core

The feature matrix in the README describes implemented features. v0.1.0 is a developer preview for positive-price time-based OHLCV and moderate retained history. The code and branding are original and independently MIT licensed. This is not an implementation of TradingView Pine Script, ChartIQ APIs or a compatible drop-in replacement.

## Before a stable 1.0

- Independent financial reference fixtures and broader browser/accessibility coverage.
- Incremental indicator caches; benchmark rendering and latency under burst feeds.
- Exchange-session calendars, gaps, holidays, overnight sessions and session-aware VWAP.
- Drawing selection, draggable handles, editing, persistent viewport, undo/redo.
- Configurable pane resizing, price-axis dragging, study legends and data tables.
- More chart types and tested negative/zero price handling where appropriate.
- Documented API stability policy and migration tests for every layout version.

## Beyond the first release

- Plugin studies and a safe extension API; workers and offscreen rendering after measurement.
- Better aggregation, corporate actions and adjusted-history conventions in separate adapters.
- Accessibility alternatives to Canvas and multilingual localization.
- Market depth, volume profiles, footprint, options analytics and advanced annotations if contributors can supply sound designs and test data.
- Framework wrappers after the vanilla API stabilizes.

There are **no implemented promises** of exchange-grade TBT ingestion, tick reconstruction, market-depth/order-flow charts, 100+ drawing tools, hundreds of indicators, strategy backtesting, mobile-native apps, news, screeners, fundamentals, broker connections, cloud workspaces or order placement. These are different product layers, not hidden features of this SDK.

Established platforms have years of specialized work behind them. Useful reference documentation: [TradingView Advanced Charts](https://www.tradingview.com/charting-library-docs/), [Lightweight Charts](https://tradingview.github.io/lightweight-charts/), [OpenAlgo Charts](https://marketcalls.github.io/openalgo-charts/). No claim of superiority or comparative performance is made. Evaluate licenses and functionality directly when choosing a production dependency.

Contributions should be small, testable and grounded in real use cases. Open an issue before proposing a major architectural or public API change. Roadmap entries are directions, not delivery dates.
