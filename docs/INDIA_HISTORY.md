# Indian-market data and local history

[Open India lab](https://malkarisreenivasulu.github.io/malkari-charts/integration.html) · [Readiness checklist](PRODUCTION_READINESS.md)

The published workspace uses **synthetic** RELIANCE, HDFCBANK, INFY, TCS, SBIN and NIFTY 50 examples. They demonstrate controls, not actual prices, research signals or current market conditions. Cash-index fixtures omit traded volume and trade-flow inputs. The options example uses illustrative Nifty strikes and premiums per underlying unit; it does not assert the current exchange lot size, expiry, fees or settlement rules.

## Sessions and timestamps

SDK timestamps are UTC epoch **seconds**. Chart labels use `Asia/Kolkata`; NSE regular cash-session bars begin at 09:15 IST and end before 15:30 IST. `NSE_REGULAR_SESSION` is a fixed-offset weekday template, **not a maintained exchange holiday service**. Supply verified holidays and special-session overrides for your dates, segment and venue. The demo includes selected late-2026 closures only. Long synthetic stress fixtures extend beyond those dates and are not a complete exchange calendar. Templates do not implement overnight sessions, DST or pre-open auctions.

```ts
import {
  NSE_REGULAR_SESSION,
  aggregateSessionBars,
  auditBars,
  normalizeKiteHistory,
  normalizeXtsHistory,
} from "malkari-charts";

const calendar = {
  ...NSE_REGULAR_SESSION,
  closedDates: ["2026-11-24"], // illustrative; supply your full verified schedule
  overrides: { "2026-11-08": { openMinute: 1080, closeMinute: 1140 } },
  // Special-session window above is illustrative, not an exchange announcement.
};
const bars = normalizeKiteHistory(restResponse);
const quality = auditBars(bars, 300, calendar);
const fifteen = aggregateSessionBars(bars, 300, 900, calendar);
chart.setData(fifteen);
```

Aggregation starts at the session open, requires complete, contiguous source candles, drops partial groups and never bridges overnight closures. For 60-minute candles, the last 15-minute remainder is omitted. If any source volume is absent, aggregate volume remains absent. Missing slots are descriptive: a no-trade interval or incorrect calendar can also explain them. Daily candles retain their provider labels; the audit skips intraday alignment and slot checks for daily data.

`normalizeKiteHistory` accepts documented REST candle arrays or SDK-style records with explicit-offset date strings. JavaScript `Date` objects should first be converted to ISO strings. `normalizeXtsHistory` accepts the XTS `result.dataReponse` pipe-delimited response (and the alternate `dataResponse` spelling). Its numeric timestamps must already be verified UTC epoch seconds. Neither adapter guesses local-epoch conventions, corrects corporate actions, sorts, deduplicates, invents volume or maps instrument IDs. Invalid or unordered candles fail validation. OI is not mapped into trade volume.

## Read-only local history viewer

Public GitHub Pages serves static files and cannot connect to your local credentials or trading database. To inspect your private history, build the site and run the optional loopback server:

```sh
npm ci
npm run site
python3 scripts/history_server.py --history-db /absolute/path/to/kuberaos.db
```

Open `http://127.0.0.1:4176/integration.html`. Choose **Local SQLite mirror**, an equity and **Daily**, then **Load history**. The server reads an existing KuberaOS `daily_price_history` table in SQLite `mode=ro`. It never creates, migrates or updates that database. Default mirror requests show the 90 calendar days ending at its latest stored date, rather than pretending old data is current. Optional date ranges are capped at 730 days and responses at 10,000 candles. Only the five listed NSE equities are supported by this example.

The chart, last-candle date and last 50 revealed rows are available together. Try replay, step and CSV export: they use revealed candles only. Event labels are explicitly illustrative and restricted to synthetic fixtures. No trade-level delta, footprints or depth are inferred from OHLCV.

### Existing Kite / Jainam XTS environments

Use a Python interpreter that already has the KuberaOS dependencies installed, and pass its checkout path:

```sh
/path/to/python scripts/history_server.py --kubera-root /absolute/path/to/KuberaOS
```

This example imports that checkout's existing read-only broker clients. It is not a standalone broker gateway or a replacement for its configuration. Keep broker credentials in the existing private environment; never put them in the demo JavaScript, URLs, layouts, repository or screenshots. Requests do not log in, refresh sessions, place orders or change broker settings.

- **Kite:** selects a current instrument token from `local_symbol_references`, or accepts an explicitly supplied token ID. It uses the configured existing Kite session. The optional ID is an exchange instrument identifier, not an access token.
- **XTS:** requires a current NSE cash exchange instrument ID and an existing market-data session token in server environment variable `MALKARI_XTS_MARKETDATA_TOKEN` or `XTS_JAINAM_MARKETDATA_TOKEN`. Configure this through your existing private environment, not a committed file or command-line argument. The example requests exchange segment 1 and the selected compression interval. Confirm provider timestamp semantics and instrument mapping for your deployment.
- Default broker daily requests cover 90 calendar days. Intraday defaults cover seven days and each request is capped at 30 days; provider retention/entitlement limits still apply.
- Missing dependencies, offline sessions, invalid instruments and expired tokens produce unavailable-history errors. Raw provider errors and credentials are not returned to the browser. There is no automatic fallback to synthetic candles under a real-source label.

The server binds to `127.0.0.1`, serves the built demo only and exposes GET history. It is a local development utility; do not forward its port or deploy it publicly. It adds no login system. Browser charts receive historical OHLCV, which still belongs to your licensed data source. CSV export is manual and local; confirm redistribution rights before sharing real records.

## What was verified for v0.3

Synthetic fixtures, parsers, feed races, cancellation, backfill, replay, calendar grouping, missing volume, broker-shaped mocked responses and sanitized failure paths are covered by automated checks. A private local mirror was also loaded read-only into the running chart. No real history is committed. Live Kite/XTS sessions were **not verified**: the available selected Python environment lacked the required broker dependencies. Their example paths require user-environment validation; tests do not imply broker certification or an exchange connection.

Official references: [Kite historical candles](https://www.kite.trade/docs/connect/v3/historical/), [Symphony market-data API](https://developers.symphonyfintech.in/doc/apimarketdata/), [NSE market holidays](https://www.nseindia.in/resources/exchange-communication-holidays), [NSE 2026 holiday circular](https://nsearchives.nseindia.com/content/circulars/CMTR71775.pdf). Verify the applicable current notices, segment and data contract.
