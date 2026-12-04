import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { testHost, testBrowser } from "./harness.mjs";
const host = await testHost();
let browser;
try {
  browser = await testBrowser();
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
  });
  await page.goto(new URL("examples.html", host.base).href, {
    waitUntil: "networkidle",
  });
  const result = await page.evaluate(async () => {
    const root = document.createElement("div");
    root.style.cssText = "width:1200px;height:650px";
    document.body.append(root);
    const { createChart } = MalkariCharts;
    const chart = createChart(root, {
        maxBars: 100000,
        pixelRatio: 1,
        instrument: "PERFORMANCE FIXTURE",
      }),
      bars = Array.from({ length: 100000 }, (_, i) => {
        const close = 100 + Math.sin(i / 120) * 5 + Math.sin(i / 19);
        return {
          time: 1700000000 + i * 60,
          open: close - 0.1,
          high: close + 0.5,
          low: close - 0.5,
          close,
          volume: 1000 + (i % 500),
        };
      }),
      frame = () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
      quantiles = (values) => {
        const a = values.slice().sort((a, b) => a - b);
        return {
          p50: a[Math.floor(a.length * 0.5)],
          p95: a[Math.min(a.length - 1, Math.floor(a.length * 0.95))],
          max: a.at(-1),
        };
      };
    const started = performance.now();
    chart.setData(bars);
    for (const type of ["ema", "supertrend", "rsi", "macd", "adx"])
      chart.addStudy({ type });
    chart.fitContent();
    await frame();
    const cold = {
      wallMs: performance.now() - started,
      rendererMs: chart.getPerformance().lastRenderMs,
      retainedBars: chart.getPerformance().retainedBars,
    };
    const dense = [];
    for (let i = 0; i < 30; i++) {
      chart.setVisibleRange({
        from: bars[i * 100].time,
        to: bars[90000 + i * 100].time,
      });
      await frame();
      dense.push(chart.getPerformance().lastRenderMs);
    }
    chart.resetView();
    await frame();
    const tail = bars.at(-1),
      updates = [],
      wall = [];
    for (let i = 0; i < 60; i++) {
      const start = performance.now();
      chart.update({ ...tail, close: tail.close + Math.sin(i) * 0.05 });
      await frame();
      updates.push(chart.getPerformance().lastRenderMs);
      wall.push(performance.now() - start);
    }
    const before = chart.getPerformance().frames;
    for (let i = 0; i < 10000; i++)
      chart.update({ ...tail, close: tail.close + Math.sin(i) * 0.05 });
    await frame();
    const coalesced = chart.getPerformance().frames - before;
    chart.destroy();
    root.remove();
    return {
      version: "0.2.0",
      browser: navigator.userAgent,
      viewport: { width: 1280, height: 800, pixelRatio: 1 },
      cold100k: cold,
      densePanRendererMs: quantiles(dense),
      tailUpdateRendererMs: quantiles(updates),
      tailUpdateWithTwoFrameWaitMs: quantiles(wall),
      burst: { updates: 10000, renderedFrames: coalesced },
      notes: [
        "Renderer CPU timings include synchronous study preparation; exclude GPU presentation and network.",
        "Wall samples deliberately wait two animation frames and include browser scheduling.",
        "One local run with 5 studies and 100k source bars. No competitor or fastest-library claim.",
      ],
    };
  });
  assert.equal(result.cold100k.retainedBars, 100000);
  assert.ok(result.burst.renderedFrames <= 2);
  mkdirSync("docs/benchmarks", { recursive: true });
  writeFileSync(
    "docs/benchmarks/browser-local.json",
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await host.close();
}
