import assert from "node:assert/strict";
import { testHost, testBrowser } from "./harness.mjs";
const host = await testHost();
let browser;
try {
  browser = await testBrowser();
  const page = await browser.newPage({
      viewport: { width: 1440, height: 1100 },
    }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(new URL("integration.html", host.base).href);
  await page.waitForFunction(
    () => window.integrationLab?.chart.getData().length === 350,
  );
  const result = await page.evaluate(() => {
    const { createChart, linkCharts, auditBars, NSE_REGULAR_SESSION } =
      MalkariCharts;
    const c = integrationLab.chart,
      data = c.getData(),
      quality = auditBars(data, 300, NSE_REGULAR_SESSION);
    const before = c.getVisibleRange();
    document.querySelector("#lab-backfill").click();
    const after = c.getVisibleRange();
    c.startReplay(30);
    const cutoff = c.getData().at(-1).time;
    c.setOptions({ maxBars: 100 });
    const safe =
      c.getData().at(-1).time === cutoff && c.getData().length === 30;
    const layout = c.saveLayout();
    layout.options.maxBars = 50;
    layout.options.pixelRatio = 2;
    c.restoreLayout(layout);
    const restored = c.getData().at(-1).time === cutoff;
    const ratio =
      document.querySelector("#lab-chart canvas").width /
      document.querySelector("#lab-chart canvas").getBoundingClientRect().width;
    let invalid = false;
    try {
      c.setMarkers([
        { id: "x", time: cutoff, position: "above", text: "a" },
        { id: "x", time: cutoff, position: "above", text: "b" },
      ]);
    } catch {
      invalid = true;
    }
    const unchanged = c.getMarkers().length === 2;
    c.setMarkers([
      {
        id: "future",
        time: cutoff + 100000,
        position: "above",
        text: "Future marker",
      },
    ]);
    const marker = c.getMarkers();
    marker[0].text = "mutated";
    const isolated = c.getMarkers()[0].text === "Future marker";
    const divs = Array.from({ length: 3 }, () => {
      const d = document.createElement("div");
      d.style.cssText = "width:500px;height:300px";
      document.body.append(d);
      return d;
    });
    const peers = divs.map((d) => createChart(d));
    for (const p of peers) p.setData(data);
    const unlink = linkCharts(peers);
    peers[1].destroy();
    peers[0].setVisibleRange({ from: data[20].time, to: data[60].time });
    const linked =
      JSON.stringify(peers[0].getVisibleRange()) ===
      JSON.stringify(peers[2].getVisibleRange());
    unlink();
    unlink();
    peers.forEach((p) => p.destroy());
    divs.forEach((d) => d.remove());
    return {
      before,
      after,
      quality,
      safe,
      restored,
      ratio,
      invalid,
      unchanged,
      isolated,
      linked,
    };
  });
  assert.deepEqual(result.before, result.after);
  assert.equal(result.quality.outOfSession, 0);
  assert.equal(result.quality.misaligned, 0);
  assert.equal(result.quality.missingSlots, 0);
  for (const key of [
    "safe",
    "restored",
    "invalid",
    "unchanged",
    "isolated",
    "linked",
  ])
    assert.equal(result[key], true, key);
  assert.ok(Math.abs(result.ratio - 2) < 0.01);
  await page.evaluate(() =>
    integrationLab.chart.setOptions({ maxBars: 20000 }),
  );
  await page.locator("#lab-load").click();
  await page.waitForFunction(
    () => integrationLab.chart.getData().length === 350,
  );
  await page.locator("#lab-aggregate").click();
  assert.ok(
    await page.evaluate(() =>
      integrationLab.chart.getData().every((b) => (b.time - 13500) % 900 === 0),
    ),
  );
  await page.locator("#lab-replay").click();
  assert.equal(
    await page.evaluate(() => integrationLab.chart.getData().length),
    30,
  );
  await page.locator("#lab-step").click();
  assert.equal(
    await page.evaluate(() => integrationLab.chart.getData().length),
    40,
  );
  await page.waitForFunction(
    () => document.querySelectorAll("#lab-table tr").length === 40,
  );
  await page.locator("#lab-stop").click();
  await page.locator("#lab-load").click();
  await page.waitForFunction(
    () => integrationLab.chart.getData().length === 350,
  );
  await page.waitForTimeout(150);
  if (!process.env.DEMO_URL)
    await page.screenshot({
      path: "demo/shots/india-integration.png",
      fullPage: true,
    });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  // Broker-shaped private history is supplied by an intercepted loopback response; never contacts a broker in CI.
  await page.route("**/api/history?*", (route) =>
    route.fulfill({
      json: {
        symbol: "RELIANCE",
        synthetic: false,
        bars: [
          {
            time: 1778039100,
            open: 100,
            high: 105,
            low: 99,
            close: 103,
            volume: 200,
          },
        ],
      },
    }),
  );
  await page.locator("#lab-provider").selectOption("sqlite");
  await page.locator("#lab-interval").selectOption("day");
  await page.locator("#lab-load").click();
  await page.waitForFunction(() => integrationLab.chart.getData().length === 1);
  assert.match(
    await page.locator("#source-badge").innerText(),
    /PRIVATE HISTORICAL/,
  );
  assert.equal(
    await page.evaluate(() => integrationLab.chart.getMarkers().length),
    0,
  );
  assert.equal(await page.locator("#lab-backfill").isDisabled(), true);
  await page.unroute("**/api/history?*");
  await page.route("**/api/history?*", (route) =>
    route.fulfill({ status: 503, json: { error: "unavailable" } }),
  );
  await page.locator("#lab-load").click();
  await page.waitForFunction(
    () =>
      document.querySelector("#source-badge").textContent ===
      "HISTORY UNAVAILABLE",
  );
  assert.equal(
    await page.evaluate(() => integrationLab.chart.getData().length),
    0,
  );
  assert.deepEqual(errors, []);
  console.log(
    "India integration checks passed: session fixture, anchored aggregation, replay retention, backfill viewport, pixel ratio, markers, disposed linked peers, mobile layout and unavailable history.",
  );
} finally {
  await browser?.close();
  await host.close();
}
