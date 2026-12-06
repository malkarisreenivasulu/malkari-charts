# Scope and roadmap

## v0.3 developer preview

Implemented: the original financial-chart SDK, 40 study types, 11 editable drawing tools, search/categories/favorites/settings, explainable historical Evidence Lens, trade-based profile/footprint chart/delta, expiration option-leg payoffs, pointer/touch interactions, replay and linked views. Read the README and API contracts for exact limits.

The upgrade uses incremental core-study caches, exact range indexes and pixel-aware rendering. It has reproducible benchmarks and Chromium/WebKit mobile-emulation checks. None of this constitutes independent certification, exhaustive physical-device coverage, platform parity or comparative performance proof.

Added in v0.3: [India integration lab and history adapters](INDIA_HISTORY.md), bounded feed lifecycle diagnostics, session-anchored aggregation, readable candle table, markers and older-history backfill. See the [readiness matrix](PRODUCTION_READINESS.md).

## Next priorities

- Independent formula fixtures, especially platform-specific seed/tie conventions.
- Fast retention-cap eviction and incremental support for the remaining studies.
- Maintained exchange holiday services, corporate actions and overnight/DST calendar support beyond the new caller-supplied fixed-offset session helpers.
- Pane resizing/reordering and broader accessibility beyond the new India lab data table.
- More drawing geometry, stronger hit testing and cancellation/gesture coverage.
- Append-oriented trade ingestion, sequence-aware adapters and measured large-volume flow performance.
- Licensed option-chain adapters, tested valuation/Greeks modules and explicit settlement assumptions, separate from execution.
- Worker/offscreen rendering only after measured needs justify it.

The optional read-only Kite/XTS history example requires local validation. There is no verified live streaming broker adapter, TBT multicast decoder, L2 order-book/DOM reconstruction, Pine interpreter, strategy fill model, option-chain service, margin engine, account system, order placement or autonomous execution in this release. The Ichimoku study is an explicitly unshifted line variant; not a projected cloud implementation. Renko is close-only fixed-size, not tick/ATR Renko. There are 11 drawing tools, not 90 or hundreds.

## References and provenance

User-supplied UX reference: [OpenAlgo live examples](https://marketcalls.github.io/openalgo-charts/examples/), particularly editable drawings, study controls and runnable examples. Also useful: [TradingView indicators](https://www.tradingview.com/charting-library-docs/latest/ui_elements/indicators/), [TradingView mobile specifics](https://www.tradingview.com/charting-library-docs/latest/mobile_specifics/), [StockCharts formula explanations](https://chartschool.stockcharts.com/table-of-contents/technical-indicators-and-overlays).

No vendor chart engine or drawing implementation was copied or added as a dependency. This SDK is original and MIT licensed. No ChartIQ/TradingView/OpenAlgo affiliation or superiority is claimed. Compare actual functionality and licenses when choosing a production dependency. Roadmap items are directions, not delivery promises.
