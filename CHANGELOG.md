# Changelog

## 0.3.0 · India integration and feed reliability

- Add an India integration lab with IST labels, readable revealed-candle table, session-quality checks, aggregation, illustrative markers, older-history backfill and replay.
- Replace public US/crypto examples with synthetic NSE equities and illustrative Nifty expiry payoffs. Omit cash-index trade volume and generated order flow.
- Add regular-session calendar helpers, caller-defined holidays/special sessions, complete session-anchored aggregation and history quality reports.
- Add validated Kite/XTS history normalizers and an optional loopback read-only local history server. Keep credentials and real market records outside the repository.
- Bound history waits, settle canceled adapters even when they ignore AbortSignal, isolate host callback/unsubscribe failures and expose feed state.
- Preserve replay causality when lowering history capacity, apply restored pixel ratio and tolerate disposed linked peers.
- Add `prependData`, event marker APIs and optional flow bucket anchoring without changing existing method signatures or v1 layouts.
- Extend regression, Python adapter and Chromium/WebKit browser checks; document integration limits and readiness checks.

This is a developer preview, not a vendor-parity or broker-certification claim. Existing 40 studies and 11 drawing types remain available.

## 0.2.0 · Developer preview

- Expand the original indicator catalog from 16 to 40 with searchable categories, favorites, applicable settings, editing, visibility and study presets.
- Add a historical explainable Evidence Lens with explicit rules, contradictions, missing values and complete-group context.
- Upgrade drawings from five placement tools to 11 editable tools, anchor/whole-object dragging, line styles, labels, locks, visibility, magnet and undo/redo.
- Add real trade-input volume profile, POC/value area, footprint, delta/CVD analytics and a visible-range chart overlay. Public examples use synthetic classified trades.
- Add editable options-leg expiration payoffs, straddle/strangle/spread/iron-condor templates, exact break-evens and global unbounded-risk detection.
- Improve speed with 11 incremental study caches, exact range extrema, pixel-aware rendering and frame coalescing. Publish workload-specific benchmark artifacts.
- Make the chart the primary workspace, improve control sizes and add portrait/landscape Chromium/WebKit mobile-emulation checks and Chromium native pinch input tests.
- Add runnable examples, advanced contract documentation and expanded negative-path/regression/browser checks.
- Preserve the v1 layout schema and existing OHLCV/feed APIs. Default font size is now 12; default/reset density uses 8 CSS pixels per bar rather than a fixed 140-bar window. Pixel ratio defaults to min(device ratio, 2). Explicit saved settings remain respected.

## 0.1.0

Initial original Canvas SDK, 16 studies, five placement drawing tools, seven views, replay, feed adapters and public synthetic demo.
