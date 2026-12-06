# API reference · v0.2.0

The exported TypeScript declarations are the contract. Times are UTC epoch seconds, prices are finite and positive, volume is nonnegative per-bar volume or omitted. Drawing time anchors can be between bar times and snap to the nearest bar when rendered.

## Construction and options

`createChart(container: HTMLElement | string, options?: ChartOptions): FinancialChart`

| Option               | Default                                | Contract                                                                          |
| -------------------- | -------------------------------------- | --------------------------------------------------------------------------------- |
| `theme`              | `dark`                                 | `dark` or `light`                                                                 |
| `colors`             | theme palette                          | Partial Theme: background, grid, text, muted, up, down, accent, crosshair, border |
| `type`               | `candlestick`                          | candlestick, hollow, ohlc, line, area, heikin-ashi, renko, footprint              |
| `timezone`           | `UTC`                                  | Valid IANA timezone for labels and calendar-day VWAP                              |
| `precision`          | 2                                      | Integer 0–8                                                                       |
| `instrument`         | Financial chart                        | Display label, at most 120 characters; not a data subscription                    |
| `maxBars`            | 20000                                  | Integer 2–100000; oldest bars evicted                                             |
| `showVolume`         | true                                   | Per-bar volume pane, hidden in Renko                                              |
| `scale`              | linear                                 | linear or log on primary price pane                                               |
| `renkoSize`          | last source close × .002 (minimum .01) | Positive fixed box size; explicitly set this for stable boxes as history changes  |
| `fontSize`           | 12                                     | 8–24 CSS pixels                                                                   |
| `barSpacing`         | 8                                      | Default/reset CSS pixels per candle, 2–40                                         |
| `pixelRatio`         | min(device ratio, 2)                   | Explicit .5–3 for canvas backing buffers                                          |
| `priceOnlyAutoScale` | false                                  | If true, keep price studies out of primary autoscale bounds                       |
| `onError`            | omitted                                | Render-error callback. Synchronous method validation throws instead.              |

A chart owns its own child shell; `destroy()` removes only that shell, observers/listeners, feed subscription and pending animation frame. Repeated destroy is safe. Methods that mutate a destroyed chart throw. Do not use an instance after destruction.

## Instance methods

| Method                                                                         | Behavior                                                                                                                |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `setData(Candle[])`                                                            | Validate/clone whole history, keep newest maxBars, exit replay, reset window, seed confirmed close. Empty array clears. |
| `update(Candle, { confirmed?: boolean })`                                      | Replace same-time tail or append newer bar; default provisional; rejects older time/replay.                             |
| `getData()`                                                                    | Clone retained source bars, or revealed prefix during replay.                                                           |
| `setOptions(Partial<ChartOptions>)`, `getOptions()`                            | Validate/merge options; changing instrument label does not fetch history.                                               |
| `addStudy(Study): string`                                                      | Returns unique ID; optional caller ID; max 20.                                                                          |
| `updateStudy(id, patch)`                                                       | Validate and update an existing study without changing its ID.                                                          |
| `removeStudy(id)`, `getStudies()`                                              | Remove or clone study configuration. To change settings remove and add.                                                 |
| `updateDrawing(id, patch)`                                                     | Edit anchors, style, label, visibility or lock; recorded in undo history.                                               |
| `selectDrawing(id \| null)`, `getSelectedDrawing()`                            | Select an object and expose draggable handles.                                                                          |
| `undoDrawing()`, `redoDrawing()`, `getDrawingHistory()`                        | 100-step undo/redo; history is not serialized. `clearDrawings({resetHistory:true})` clears cross-instrument history.    |
| `setMagnet(boolean)`, `setDrawingStyle(style)`                                 | Snap new/edited anchors to source OHLC; defaults for new drawings.                                                      |
| `addDrawing(Drawing)`, `removeDrawing(id)`, `clearDrawings()`, `getDrawings()` | Validated anchors, max 200, unique IDs.                                                                                 |
| `setDrawingTool(type \| 'pan')`                                                | horizontal/vertical: one click; trend/rectangle/fibonacci: two clicks.                                                  |
| `addAlert(PriceAlert)`, `removeAlert(id)`, `getAlerts()`                       | Max 100, unique IDs. Local crossing events on confirmed updates.                                                        |
| `addComparison(id, Point[], color?)`, `removeComparison(id)`                   | Max 5; ascending positive price points; exact-time return pane.                                                         |
| `fitContent()`, `resetView()`                                                  | All visible bars, or latest bars at configured CSS-pixel density.                                                       |
| `setVisibleRange({from,to})`, `getVisibleRange()`                              | UTC time range mapped to loaded bars; range may clamp to available data.                                                |
| `setCrosshair(time \| null)`                                                   | Set nearest bar crosshair without re-emitting crosshair event.                                                          |
| `startReplay(revealed = 1)`                                                    | Reveal a positive integer prefix within loaded history.                                                                 |
| `stepReplay(bars = 1)`, `stopReplay()`                                         | Positive step, clamped to end; exit to full retained source.                                                            |
| `saveLayout()`, `restoreLayout(layout)`                                        | Version 1 options/studies/drawings/alerts; validate before applying.                                                    |
| `exportCSV(): string`                                                          | Retained/revealed source numeric CSV, CRLF lines.                                                                       |
| `exportImage(): string`                                                        | Current chart PNG data URL, excluding overlay and surrounding app.                                                      |
| `on(event, handler): () => void`                                               | Subscribe; returned function unsubscribes.                                                                              |
| `destroy()`                                                                    | Release resources; also disconnect a feed attached via connectFeed.                                                     |

`Study = { id?, type, period?, fast?, slow?, signal?, multiplier?, color?, visible? }`. Periods are integers 2–500. Multipliers are positive, at most 20. MACD fast < slow. Study settings not applicable to a type are ignored. No script execution or arbitrary Pine-style expressions.

`Drawing = { id, type, points: [{time,price}, ...], color?, label?, locked?, visible?, lineWidth?, dash? }`. Horizontal/vertical/text require one anchor; others require two. Types: horizontal, vertical, trend, ray, extended, arrow, rectangle, ellipse, fibonacci, measure, text. Width 1–6, dash solid/dashed/dotted. Pointer locks protect anchors; the host API may still update/delete a locked object. Fibonacci levels are 0, .236, .382, .5, .618, .786 and 1. Labels are at most 100 characters.

`PriceAlert = { id, price, direction: 'above' | 'below', enabled? }`. Above crossing: prior confirmed close < level and new confirmed close ≥ level; below reverses inequalities. Confirmed timestamps are deduplicated. Correcting an already confirmed bar does not re-evaluate it. The host must mark confirmations correctly.

## Events

| Event       | Payload                                             |
| ----------- | --------------------------------------------------- | -------------------- | ---------------------------------------- |
| `crosshair` | `{time: number                                      | null, candle: Candle | null}`; derived candle in HA/Renko views |
| `range`     | `{from,to}` or null                                 |
| `data`      | `{count, change: 'set'                              | 'append'             | 'replace'}`                              |
| `drawing`   | Cloned drawing array after user/API drawing changes |
| `alert`     | `{alert, candle}` after a confirmed crossing        |
| `replay`    | `{active, revealed, total}`                         |
| `error`     | `{message}` for rendering failures                  |
| `selection` | Cloned selected drawing, or null.                   |
| `destroy`   | undefined; release attached resources               |

Host listener exceptions are isolated so they cannot stop rendering/feed delivery. Handle errors in your own callbacks; this isolation does not log them.

## Utility exports

`validateBar`, `validateBars`, `validatePoints`, `validateStudy`, `validateDrawing`, `validateAlert`, `validateLayout`, `parseCSV`, `toCSV`, `heikinAshi`, `renko`, `chartTypes`, `studyTypes`, `calculateStudy`, and pure indicator functions (`sma`, `ema`, `wma`, `hma`, `smooth`, `trueRange`, `atr`, `rsi`, `adx`, `supertrend`, `vwap`, `bollinger`, `macd`, `stochastic`, `obv`, `cci`, `roc`, `donchian`).

`calculateStudy(bars, study, timezone = 'UTC')` returns `{id,type,pane,plots,levels?,bounds?}`. Each plot has `{name,values,color,histogram?}` with aligned nullable values. Pure math helpers assume valid numeric inputs; use the validators on external data. `version` exposes the SDK version.

`connectFeed(chart, DataFeed, {symbol,interval})` returns a Promise of disconnect. It cancels the previous feed and ignores its late history. `disconnectFeed(chart)` explicitly disconnects. `linkCharts(charts)` returns unlink. See [the feed contract](GETTING_STARTED.md#3-connect-a-history-and-streaming-feed) for gap-free handoff responsibilities.

## Research and geometry additions

| Method                                                                     | Contract                                                                                                          |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `getStudyValues()`                                                         | Current source-study readouts: ID/type/pane and latest plot name/color/value; avoids cloning full history.        |
| `getTrendLens(time?)`                                                      | Rule-based evidence at latest revealed source bar or at/before the supplied timestamp.                            |
| `setTradeData(trades, FlowOptions)`                                        | Validate/copy ordered individual trades and profile/bin interval settings; not serialized in layouts.             |
| `clearTradeData()`                                                         | Clear trade inputs and settings. connectFeed also clears old instrument trade data.                               |
| `setVolumeProfileVisible(boolean)`                                         | Toggle source-price profile overlay. Hidden in HA/Renko derived views.                                            |
| `getFlowSnapshot()`                                                        | Cloned visible-range profile and footprints, bounded by replay. Null without trade settings/data range.           |
| `getPerformance()`                                                         | Last renderer CPU ms, rendered frame count, visible source count and retained count. Not GPU FPS or feed latency. |
| `timeToCoordinate(time)`, `coordinateToTime(x)`                            | Current-view nearest source time mapping / logical bar mapping, nullable without data.                            |
| `priceToCoordinate(price, paneIndex?)`, `coordinateToPrice(y, paneIndex?)` | Map using the last rendered pane scale (default price pane); null without a matching pane.                        |

New exports: `studyCatalog`, `StudyCache`, `TrendLensCache`, `analyzeTrend`, `aggregateBars`, `validateTrades`, `validateFlowOptions`, `volumeProfile`, `analyzeFlow`, `validateOptionLegs`, `expirationProfit`, `analyzePayoff` and their interfaces. `StudyCache.sync` returns borrowed cached plot arrays for trusted ordered append/tail-update inputs; do not mutate them. Full history replacement is detected by changed candle identities. See [advanced contracts](ADVANCED.md).

The chart does not synthesize Greeks, depth, exchange sessions, option prices or aggressor sides. See [performance limits](PERFORMANCE.md) for cache rebuild and retention-cap behavior.

## v0.3 integration additions

`connectFeed(chart, feed, request, options?)` remains compatible with the original three-argument form. Optional `historyTimeoutMs` defaults to 30,000 (0 disables, maximum 300,000). `onState(state)` receives detached lifecycle diagnostics; `getFeedState(chart)` returns the last state or null. History errors reject after cleanup; canceled/superseded loads settle without replacing the new chart. Unsubscribe and diagnostic-callback exceptions cannot prevent cleanup. Subscription attachment is not proof of feed freshness. Error codes contain no raw provider messages.

`chart.prependData(olderBars)` accepts strictly ascending candles older than the earliest retained candle. Overlaps are ignored, current candles are not revised, and available capacity limits acceptance to the newest older candidates. Returns `{added, updated:0, evicted}`; evicted counts rejected older candidates. Empty charts use ordinary bounded `setData` behavior. Preserves the visible timestamp range and replay cutoff for source-indexed price views. Renko geometry may change when earlier source context is introduced. A data event with `change:'prepend'` is additive to the existing set/append/replace values. Host exhaustive switches should handle it.

`chart.setMarkers([{id,time,position:'above'|'below',text,color?}])` replaces up to 1,000 event markers atomically. IDs must be unique, text is limited to 40 characters and time is UTC seconds. `getMarkers()` returns copies. Labels render on the nearest revealed candle only when their timestamps lie within revealed history; hidden for Renko. Markers are host data and are not included in version 1 layouts. Clear them explicitly when changing instruments; the integration lab does so.

`FlowOptions.anchorSeconds` optionally shifts fixed-duration UTC bucket boundaries. Default zero preserves existing behavior. For NSE regular cash-session alignment use 13,500 seconds (03:45 UTC); this is a fixed daily anchor, not a session/holiday filter. Supply only valid-session trades separately.

`sessionAt`, `nextSessionTime`, `aggregateSessionBars`, `auditBars`, `NSE_REGULAR_SESSION`, `normalizeKiteHistory` and `normalizeXtsHistory` are exported pure helpers. See [Indian-market contracts and examples](INDIA_HISTORY.md).
