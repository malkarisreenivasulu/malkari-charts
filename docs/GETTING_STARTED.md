# Getting started

## 1. Explore locally

Clone the repository, run `npm ci`, then `npm run site`. Serve `site-dist` with `python3 -m http.server 4173 --directory site-dist`. Open `http://localhost:4173`. The chart container needs an explicit nonzero height. It resizes with its container through ResizeObserver.

The demo is synthetic. The timeframe buttons generate different illustrative series; they do not aggregate licensed exchange history. The simulator emits generated full bars, not real prices. No weekend/holiday calendar is applied to the synthetic timestamps.

## 2. Install in a host application

Use the versioned GitHub release tarball documented in the README. The package contains ESM, CommonJS, browser IIFE and declarations. Runtime dependencies: none. Development dependencies are build/test tools only.

```ts
import { createChart } from 'malkari-charts';
const chart = createChart(document.querySelector<HTMLElement>('#chart')!, {
  theme: 'dark', instrument: 'YOUR SYMBOL', timezone: 'Asia/Kolkata',
  precision: 2, showVolume: true, maxBars: 20000,
});
chart.setData(yourValidatedHistory);
const id = chart.addStudy({ type: 'rsi', period: 14 });
chart.removeStudy(id);
```

For framework-free HTML, copy `dist/malkari-charts.browser.js` to your site, load it with a normal `<script>` and use `const chart = MalkariCharts.createChart('#chart')`. No CDN is required. Node imports support pure indicator/data functions; constructing a chart requires a browser DOM.

## 3. Connect a history and streaming feed

```ts
import { connectFeed, disconnectFeed, type DataFeed } from 'malkari-charts';

const feed: DataFeed = {
  async history({ symbol, interval, signal }) {
    // This is an endpoint YOU implement, not an endpoint supplied by this SDK.
    const query = new URLSearchParams({ symbol, interval });
    const res = await fetch(`/your-own-backend/history?${query}`, { signal });
    if (!res.ok) throw new Error('History unavailable');
    return res.json(); // Map provider data to Candle[] before returning.
  },
  subscribe({ symbol, interval, signal }, update) {
    // Your connection manager handles credentials, reconnect and normalization.
    const subscription = yourConnection.subscribeBars(symbol, interval, event => {
      update(event.fullBar, { confirmed: event.isClosed });
    });
    return () => subscription.unsubscribe();
  },
};

try {
  const disconnect = await connectFeed(chart, feed, { symbol: 'RELIANCE', interval: '5m' });
  // connectFeed automatically cancels a previous connection for this chart.
  // disconnect() or disconnectFeed(chart) when changing views. destroy also disconnects.
} catch {
  // Show a clear unavailable/stale state in YOUR interface.
}
```

`yourConnection`, `/your-own-backend/history`, `event.fullBar` and `event.isClosed` are explanatory placeholders. The SDK does not ship a Jainam, XTS, Kite or any other broker client. Trade-level flow requires an additional licensed individual-trade feed; OHLCV does not provide aggressor side. Feed authentication belongs to your application. Never put broker app secrets in a public browser bundle, GitHub Pages, screenshots or saved layouts.

History and subscription must have a **gap-free handoff managed by your adapter** (for example, buffer the socket while obtaining history and merge by timestamp). `connectFeed` obtains history then subscribes; it does not invent missing bars, reconcile out-of-order ticks or guarantee provider delivery. Supply only unique ordered history and latest-bar updates. Bound provider messages and catch asynchronous update errors in your subscription callback.

Only `{ confirmed: true }` updates evaluate alerts, once per new confirmed timestamp. Seed history, provisional updates, replay and repeated confirmations do not emit alerts. If a host skips a bar close, the SDK does not infer that confirmation. Alert crossings compare confirmed closes; no intrabar-touch detection, background worker, notification service or broker execution exists.

## 4. React lifecycle

```tsx
import { useEffect, useRef } from 'react';
import { createChart, type Candle } from 'malkari-charts';

export function PriceChart({ bars }: { bars: Candle[] }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!root.current) return;
    const chart = createChart(root.current, { timezone: 'Asia/Kolkata' });
    chart.setData(bars);
    chart.addStudy({ type: 'supertrend', period: 10, multiplier: 3 });
    return () => chart.destroy();
  }, [bars]); // Simple example: rebuilds for each new bars reference.
  return <div ref={root} style={{ height: 520 }} />;
}
```

For frequent updates, create the chart once, retain the instance in a ref, call `setData` when the instrument changes, and `update` for full-bar streaming events. Clean up subscriptions and the instance on unmount. The example does not require or bundle React.

## 5. Drawings, replay, export

```ts
chart.setDrawingTool('trend'); // two clicks in the price pane; Escape cancels
chart.addDrawing({ id: 'support', type: 'horizontal', points: [{ time: 1791785700, price: 100 }] });
chart.startReplay(100);        // requires at least 100 source bars
chart.stepReplay(1);
const revealedCSV = chart.exportCSV();
chart.stopReplay();
const pngDataURL = chart.exportImage();
const layout = chart.saveLayout(); // options, studies, drawings, alerts only
chart.restoreLayout(layout);      // validates before mutation
```

Drawings support selection, drag handles, whole-object movement, styles, visibility, locks and undo/redo. There is no freehand tool. Use `updateDrawing`, `selectDrawing`, `undoDrawing` and `redoDrawing` for host controls. PNG contains the chart, not the entire application interface or crosshair overlay. Take browser screenshots for full workspace imagery.

Layout data is not market history, replay progress, feed configuration, comparison data or pan/zoom state. Treat externally supplied layouts as untrusted and handle validation exceptions. Do not use instrument names, drawing labels or IDs as secret storage.

## 6. Linked charts and comparisons

```ts
import { linkCharts } from 'malkari-charts';
const unlink = linkCharts([chart, secondChart]);
chart.addComparison('Benchmark', orderedPositivePricePoints, '#e3b96f');
// Separate percentage-return pane, rebased at the first exact time match.
// Missing exact matches remain gaps. No interpolation or forward filling.
unlink();
```

Use compatible timeframes. The primary return series uses the first comparison's first matching source timestamp as its baseline. Each comparison starts at its own first match; for a fair multi-series comparison use the same start and timestamps. Comparisons are hidden in Renko mode.

## 7. Advanced workspace

See [ADVANCED.md](ADVANCED.md) for explicit trade inputs, volume profile/value area conventions, footprint/CVD boundaries, options expiry payoff and the historical Evidence Lens. The [runnable examples](https://malkarisreenivasulu.github.io/malkari-charts/examples.html) use actual SDK functions and synthetic fixtures.
