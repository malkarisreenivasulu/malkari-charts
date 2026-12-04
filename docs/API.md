# API reference · v0.1.0

The exported TypeScript declarations are the contract. Times are UTC epoch seconds, prices are finite and positive, volume is nonnegative per-bar volume or omitted. Drawing time anchors can be between bar times and snap to the nearest bar when rendered.

## Construction and options

`createChart(container: HTMLElement | string, options?: ChartOptions): FinancialChart`

| Option | Default | Contract |
|---|---|---|
| `theme` | `dark` | `dark` or `light` |
| `colors` | theme palette | Partial Theme: background, grid, text, muted, up, down, accent, crosshair, border |
| `type` | `candlestick` | candlestick, hollow, ohlc, line, area, heikin-ashi, renko |
| `timezone` | `UTC` | Valid IANA timezone for labels and calendar-day VWAP |
| `precision` | 2 | Integer 0–8 |
| `instrument` | Financial chart | Display label, at most 120 characters; not a data subscription |
| `maxBars` | 20000 | Integer 2–100000; oldest bars evicted |
| `showVolume` | true | Per-bar volume pane, hidden in Renko |
| `scale` | linear | linear or log on primary price pane |
| `renkoSize` | last source close × .002 (minimum .01) | Positive fixed box size; explicitly set this for stable boxes as history changes |
| `fontSize` | 11 | 8–24 CSS pixels |
| `onError` | omitted | Render-error callback. Synchronous method validation throws instead. |

A chart owns its own child shell; `destroy()` removes only that shell, observers/listeners, feed subscription and pending animation frame. Repeated destroy is safe. Methods that mutate a destroyed chart throw. Do not use an instance after destruction.

## Instance methods

| Method | Behavior |
|---|---|
| `setData(Candle[])` | Validate/clone whole history, keep newest maxBars, exit replay, reset window, seed confirmed close. Empty array clears. |
| `update(Candle, { confirmed?: boolean })` | Replace same-time tail or append newer bar; default provisional; rejects older time/replay. |
| `getData()` | Clone retained source bars, or revealed prefix during replay. |
| `setOptions(Partial<ChartOptions>)`, `getOptions()` | Validate/merge options; changing instrument label does not fetch history. |
| `addStudy(Study): string` | Returns unique ID; optional caller ID; max 20. |
| `removeStudy(id)`, `getStudies()` | Remove or clone study configuration. To change settings remove and add. |
| `addDrawing(Drawing)`, `removeDrawing(id)`, `clearDrawings()`, `getDrawings()` | Validated anchors, max 200, unique IDs. |
| `setDrawingTool(type \| 'pan')` | horizontal/vertical: one click; trend/rectangle/fibonacci: two clicks. |
| `addAlert(PriceAlert)`, `removeAlert(id)`, `getAlerts()` | Max 100, unique IDs. Local crossing events on confirmed updates. |
| `addComparison(id, Point[], color?)`, `removeComparison(id)` | Max 5; ascending positive price points; exact-time return pane. |
| `fitContent()`, `resetView()` | All visible bars, or most recent 140 logical bars. |
| `setVisibleRange({from,to})`, `getVisibleRange()` | UTC time range mapped to loaded bars; range may clamp to available data. |
| `setCrosshair(time \| null)` | Set nearest bar crosshair without re-emitting crosshair event. |
| `startReplay(revealed = 1)` | Reveal a positive integer prefix within loaded history. |
| `stepReplay(bars = 1)`, `stopReplay()` | Positive step, clamped to end; exit to full retained source. |
| `saveLayout()`, `restoreLayout(layout)` | Version 1 options/studies/drawings/alerts; validate before applying. |
| `exportCSV(): string` | Retained/revealed source numeric CSV, CRLF lines. |
| `exportImage(): string` | Current chart PNG data URL, excluding overlay and surrounding app. |
| `on(event, handler): () => void` | Subscribe; returned function unsubscribes. |
| `destroy()` | Release resources; also disconnect a feed attached via connectFeed. |

`Study = { id?, type, period?, fast?, slow?, signal?, multiplier?, color?, visible? }`. Periods are integers 2–500. Multipliers are positive, at most 20. MACD fast < slow. Study settings not applicable to a type are ignored. No script execution or arbitrary Pine-style expressions.

`Drawing = { id, type, points: [{time,price}, ...], color?, label? }`. Horizontal/vertical require one anchor; others require two. Fibonacci levels are 0, .236, .382, .5, .618, .786 and 1. Labels are at most 100 characters.

`PriceAlert = { id, price, direction: 'above' | 'below', enabled? }`. Above crossing: prior confirmed close < level and new confirmed close ≥ level; below reverses inequalities. Confirmed timestamps are deduplicated. Correcting an already confirmed bar does not re-evaluate it. The host must mark confirmations correctly.

## Events

| Event | Payload |
|---|---|
| `crosshair` | `{time: number|null, candle: Candle|null}`; derived candle in HA/Renko views |
| `range` | `{from,to}` or null |
| `data` | `{count, change: 'set'|'append'|'replace'}` |
| `drawing` | Cloned drawing array after user/API drawing changes |
| `alert` | `{alert, candle}` after a confirmed crossing |
| `replay` | `{active, revealed, total}` |
| `error` | `{message}` for rendering failures |
| `destroy` | undefined; release attached resources |

Host listener exceptions are isolated so they cannot stop rendering/feed delivery. Handle errors in your own callbacks; this isolation does not log them.

## Utility exports

`validateBar`, `validateBars`, `validatePoints`, `validateStudy`, `validateDrawing`, `validateAlert`, `validateLayout`, `parseCSV`, `toCSV`, `heikinAshi`, `renko`, `chartTypes`, `studyTypes`, `calculateStudy`, and pure indicator functions (`sma`, `ema`, `wma`, `hma`, `smooth`, `trueRange`, `atr`, `rsi`, `adx`, `supertrend`, `vwap`, `bollinger`, `macd`, `stochastic`, `obv`, `cci`, `roc`, `donchian`).

`calculateStudy(bars, study, timezone = 'UTC')` returns `{id,type,pane,plots,levels?,bounds?}`. Each plot has `{name,values,color,histogram?}` with aligned nullable values. Pure math helpers assume valid numeric inputs; use the validators on external data. `version` exposes the SDK version.

`connectFeed(chart, DataFeed, {symbol,interval})` returns a Promise of disconnect. It cancels the previous feed and ignores its late history. `disconnectFeed(chart)` explicitly disconnects. `linkCharts(charts)` returns unlink. See [the feed contract](GETTING_STARTED.md#3-connect-a-history-and-streaming-feed) for gap-free handoff responsibilities.
