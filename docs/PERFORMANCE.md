# Performance and measurement

`npm run bench` runs deterministic synthetic OHLCV through the 16 study calculations at 20,000 bars and reports timing on the current machine. The output records Node version and platform. It is a reproducible study-computation baseline, **not a browser rendering, network latency, trading or competitor benchmark**. Results vary with hardware, runtime, warm-up and configured periods.

The Canvas renderer clips drawing to the visible range and coalesces rendering requests through requestAnimationFrame. It retains at most `maxBars` source candles (default 20,000; permitted 2–100,000). Data validation clones inputs. Study recalculation is currently over the whole retained/revealed prefix after each change; some rolling-window indicators use O(n×period) work. Daily VWAP uses Intl timezone formatting per bar. This is intentionally straightforward code, with clear room for optimization.

Keep feed normalization outside the chart. Batch bursts to an appropriate UI cadence, apply bounded queues and monitor gaps/staleness in your adapter. Do not send every order-book event through `update`, treat last-trade quotes as OHLC bars, or claim TBT throughput based on this benchmark.

A real production evaluation should measure frame time, retained memory, p50/p95 update latency and data correctness on the intended browsers, devices, study stack and provider cadence. Use synthetic or licensed fixtures; do not publish private market data or access credentials with profiling results.
