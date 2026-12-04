# Performance and measurement · v0.2

The SDK uses the following optimizations:

- Coalesced requestAnimationFrame rendering. A burst of source updates schedules a render, rather than drawing every tick.
- Exact incremental append/tail-replacement caches for SMA, EMA, RMA, WMA, ATR, RSI, MACD, ADX, Supertrend, VWAP and OBV. Replacing the forming bar rolls back its previous state before recomputing; it does not apply a second smoothing step to the same bar.
- Exact segment-tree range extrema for price, volume and study scales. Panning does not repeatedly allocate full-window arrays to calculate scale bounds.
- Pixel-aware OHLC envelopes in dense views. Study line sampling retains extrema in source order and explicit missing-value boundaries. Dense volume displays the peak source-bar volume in a pixel bucket, not a newly fabricated tradable bar.
- Crosshairs on a separate overlay canvas, default pixel-ratio cap 2, configurable pixel ratio and candle spacing. Inspection and CSV retain original source data.

## Reproduce

```sh
npm run site
npm run bench
npm run bench:browser
```

[Node result](benchmarks/node-local.json) · [Chromium result](benchmarks/browser-local.json). These artifacts record the measured workloads, sample quantiles, runtime/platform and assumptions. They are one local run, not hardware-independent guarantees. Do not turn these into a “world's fastest” or competitor claim.

The Node run computes all 40 studies on 20,000 synthetic candles, then compares 200 tail replacements across eight studies using the full reference and incremental cache. Both use the same inputs. The ratio refers only to that calculation workload, not total application acceleration or exchange tick throughput.

The browser run uses 100,000 positive-price candles, five studies, a 1200×650 chart, pixel ratio 1 and a 1280×800 viewport. It records cold setup plus first-paint wait, renderer CPU for 30 dense range changes, and renderer CPU for 60 tail updates on a recent-candle view. Separate wall samples deliberately wait two animation frames, so they include scheduling delays. A 10,000-update synchronous burst verifies render coalescing. Renderer CPU excludes GPU presentation, network, parsing from a broker, the app's evidence/flow panels and trade-profile analysis.

Use the committed JSON for exact numbers. A representative local run after the range-index improvement had dense panning around 6 ms median and forming-bar rendering around 2–3 ms median; those are workload-specific observations. Frame smoothness on physical mobile hardware still needs device testing.

## Limits

Default history retention is 20,000 bars, maximum 100,000. A source replacement, oldest-bar eviction, replay rewind or changed study configuration rebuilds affected caches. **Appending at the retention cap therefore still has full-recalculation costs**. Studies outside the 11 cached types also recalculate their retained prefix; several have O(n×period) work. Comparisons, derived HA/Renko views and large trade/profile analyses have additional costs. There is no worker, WebGL/WebGPU renderer, million-bar guarantee or exchange-TBT ingestion claim.

Scale indexes consume extra memory in exchange for fast exact queries. Destroying an instance releases canvases, observers, feed callbacks, data arrays, indexes and caches. Repeated destroy is safe.

For production evaluation, measure p50/p95 end-to-end latency, frame presentation, retained memory and correctness on your actual licensed feed, browsers, devices, studies and provider cadence. Batch bursts and bound queues in the adapter. A quote is not an OHLC bar; a market-depth update is not a classified trade.
