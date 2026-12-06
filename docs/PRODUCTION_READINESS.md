# Integration readiness · v0.3

This release hardens the existing SDK and adds an inspectable India data workflow. It remains a developer preview. A successful CI run demonstrates the checked contracts, not suitability for every market, feed, browser or production application.

## Release evidence

| Area                    | Implemented and checked                                                                                                                                             | Remaining limits                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Feed ownership          | One active feed per chart, stale history suppression, explicit cancellation, destroy cleanup, bounded history timeout, guarded host callbacks and update validation | No reconnect/backoff, heartbeat, sequence recovery or stale-quote detector; the host owns those policies                   |
| Diagnostics             | `getFeedState` and `onState`: loading/ready/streaming/error/disconnected, counts, last candle time and bounded error codes                                          | Streaming means a subscription was attached; it does not prove connectivity, freshness or market activity                  |
| History                 | Atomic validation, optional prepend, capacity bounds, preserved timestamp viewport and replay cutoff                                                                | Prepend ignores overlaps and accepts only strictly older candles; capacity may reject older candidates                     |
| Replay                  | Data/CSV/flow remain revealed-prefix based; lowering retention cannot expose future bars                                                                            | Reducing capacity can discard unretained future history; reload history to recover it                                      |
| Calendar/data quality   | IST examples, regular-session template, caller-supplied closures/overrides, complete-group aggregation, missing-volume checks                                       | No maintained holiday service, corporate-action adjustment, overnight/DST calendar or futures-roll service                 |
| Markers                 | Bounded validated event labels, detached copies, only rendered within revealed history                                                                              | No event service; labels are host data, not verified corporate events; not serialized into v1 layouts; hidden for Renko    |
| Browser/lifecycle       | Chromium/WebKit pointer and mobile emulation, disposed linked peers, restored pixel ratio, responsive data table                                                    | No exhaustive real-device, assistive-technology or long-duration soak certification                                        |
| Distribution            | ESM/CJS/browser bundle, NodeNext declarations, fresh package-consumer checks, release checksums, pinned dependencies                                                | Not published to npm; no independent supply-chain audit                                                                    |
| Private history example | Loopback read-only SQLite/Kite/XTS paths, no raw provider errors, no login or order endpoints                                                                       | SQLite tested with private mirror; direct broker sessions not verified; local example depends on existing KuberaOS clients |

## Before using your own feed

1. Confirm data licensing, instrument identity, timezone, bar boundaries, volume units, adjustment policy, tick size and supported intervals. Keep credentials server-side.
2. Compare study outputs against independent fixtures using the documented seed and rounding conventions. Indicators are decision support, not validated return forecasts.
3. Implement and test your feed's reconnect, out-of-order handling, correction policy, heartbeat, stale data and session rollover behavior. Publish full replacement candles through `update`, never cumulative-volume deltas.
4. Choose explicit history/retention limits and benchmark your actual studies, drawings and trade-level workloads on target hardware. Cap eviction and uncached studies can trigger full recalculation.
5. Test UI teardown, changing symbols during loading, missing history, slow providers, malformed updates, partial sessions, replay isolation, keyboard/touch controls and your own accessibility requirements.
6. Reconcile option expiry, quantities/lot sizes, premiums, costs and settlement assumptions separately. The payoff engine does not supply live chains, Greeks, margin or execution.

No real order placement, autonomous trading, account management or execution hook is included. Public demo data is synthetic. [India history guide](INDIA_HISTORY.md) · [Formula conventions](INDICATORS.md) · [Performance limits](PERFORMANCE.md) · [Roadmap](ROADMAP.md).
