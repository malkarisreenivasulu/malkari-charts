import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
const root = resolve("site-dist");
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".md": "text/plain",
};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const path = resolve(root, "." + decodeURIComponent(url.pathname));
    if (path !== root && !path.startsWith(root + sep)) {
      res.writeHead(403).end();
      return;
    }
    const file = (await stat(path)).isDirectory()
      ? resolve(path, "index.html")
      : path;
    res.writeHead(200, {
      "Content-Type": mime[extname(file)] ?? "application/octet-stream",
    });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base =
  process.env.DEMO_URL ?? `http://127.0.0.1:${server.address().port}`;
const executablePath =
  process.env.CHROME_PATH ??
  (process.platform === "darwin"
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    : undefined);
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath });
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1450 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.demo?.chart.getData().length === 600);
  await page.evaluate(() => document.fonts.ready);
  // SDK lifecycle, invalid-data transactionality, layout secrecy, replay and confirmed alert semantics.
  const result = await page.evaluate(async () => {
    const { createChart, connectFeed } = MalkariCharts;
    const host = document.createElement("div");
    host.style.cssText = "width:600px;height:400px";
    document.body.append(host);
    const c = createChart(host, {
      instrument: "TEST",
      timezone: "UTC",
      token: "NEVER_SERIALIZE",
    });
    const b = {
      time: 1700000000,
      open: 10,
      high: 12,
      low: 9,
      close: 11,
      volume: 100,
    };
    c.setData([b, { ...b, time: b.time + 1, close: 12 }]);
    let invalid = false;
    try {
      c.setData([b, b]);
    } catch {
      invalid = true;
    }
    const unchanged = c.getData().length === 2;
    const badLayout = c.saveLayout();
    badLayout.options.precision = -1;
    let bad = false;
    try {
      c.restoreLayout(badLayout);
    } catch {
      bad = true;
    }
    const oldPrecision = c.getOptions().precision;
    c.addStudy({ type: "rsi", period: 2, secret: "NEVER_SERIALIZE" });
    c.addDrawing({
      id: "draw",
      type: "horizontal",
      points: [{ time: b.time, price: 11 }],
      secret: "NEVER_SERIALIZE",
    });
    c.addAlert({
      id: "a",
      price: 12.5,
      direction: "above",
      secret: "NEVER_SERIALIZE",
    });
    const layout = JSON.stringify(c.saveLayout());
    let alerts = 0;
    c.on("alert", () => alerts++);
    c.update({ ...b, time: b.time + 2, high: 14, close: 13 });
    const provisionalAlerts = alerts;
    c.update(
      { ...b, time: b.time + 2, high: 14, close: 13 },
      { confirmed: true },
    );
    c.update(
      { ...b, time: b.time + 2, high: 14, close: 13 },
      { confirmed: true },
    );
    const confirmedAlerts = alerts;
    c.startReplay(1);
    const replayCSV = c.exportCSV(),
      replayLast = c.getData().at(-1).time;
    let streamBlocked = false;
    try {
      c.update({ ...b, time: b.time + 3 });
    } catch {
      streamBlocked = true;
    }
    c.stepReplay();
    const replayCount = c.getData().length;
    c.stopReplay();
    // Older history resolving after a new connection must not replace the new instrument.
    let release,
      lateUnsub = 0;
    const old = {
      history: () => new Promise((r) => (release = r)),
      subscribe: () => () => lateUnsub++,
    };
    const pending = connectFeed(c, old, { symbol: "OLD", interval: "1m" });
    let deliver,
      unsub = 0;
    const disconnect = await connectFeed(
      c,
      {
        history: async () => [b],
        subscribe: (_r, cb) => {
          deliver = cb;
          return () => unsub++;
        },
      },
      { symbol: "NEW", interval: "1m" },
    );
    release([{ ...b, close: 10 }]);
    await pending;
    const fresh =
      c.getData()[0].close === 11 && c.getOptions().instrument === "NEW";
    deliver({ ...b, time: b.time + 1 });
    const streaming = c.getData().length === 2;
    c.destroy();
    deliver({ ...b, time: b.time + 2 });
    disconnect();
    host.remove();
    return {
      invalid,
      unchanged,
      bad,
      oldPrecision,
      secrets: layout.includes("NEVER_SERIALIZE"),
      provisionalAlerts,
      confirmedAlerts,
      replayCSV,
      replayLast,
      replayCount,
      streamBlocked,
      fresh,
      streaming,
      unsub,
      lateUnsub,
      canvases: host.querySelectorAll("canvas").length,
    };
  });
  assert.equal(result.invalid, true);
  assert.equal(result.unchanged, true);
  assert.equal(result.bad, true);
  assert.equal(result.oldPrecision, 2);
  assert.equal(result.secrets, false);
  assert.equal(result.provisionalAlerts, 0);
  assert.equal(result.confirmedAlerts, 1);
  assert.equal(result.replayCount, 2);
  assert.equal(result.streamBlocked, true);
  assert.equal(result.replayLast, 1700000000);
  assert.equal(result.replayCSV.split("\r\n").length, 2);
  assert.equal(result.fresh, true);
  assert.equal(result.streaming, true);
  assert.equal(result.unsub, 1);
  assert.equal(result.lateUnsub, 0);
  assert.equal(result.canvases, 0);
  // Real user controls and download output.
  await page.locator("#study-open").click();
  await page.locator('[data-study="macd"]').click();
  await page.locator("#study-form button[type=submit]").click();
  assert.equal(await page.evaluate(() => demo.chart.getStudies().length), 6);
  await page.locator("#chart-type").selectOption("heikin-ashi");
  await page.locator("#chart-type").selectOption("renko");
  await page.waitForTimeout(80);
  assert.ok(
    (await page.evaluate(() => demo.chart.exportImage())).startsWith(
      "data:image/png;base64,",
    ),
  );
  await page.locator("#chart-type").selectOption("candlestick");
  await page.locator("[data-tool=trend]").click();
  const box = await page.locator("#chart").boundingBox();
  await page.mouse.click(box.x + box.width * 0.25, box.y + 90);
  await page.mouse.click(box.x + box.width * 0.7, box.y + 135);
  assert.equal(await page.evaluate(() => demo.chart.getDrawings().length), 1);
  await page.locator("[data-tool=pan]").click();
  const before = await page.evaluate(() => demo.chart.getVisibleRange());
  await page.mouse.move(box.x + box.width * 0.5, box.y + 100);
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(100);
  const after = await page.evaluate(() => demo.chart.getVisibleRange());
  assert.ok(after.to - after.from < before.to - before.from);
  await page.locator("#chart canvas").last().press("ArrowLeft");
  await page.locator("#replay-start").click();
  assert.equal(await page.evaluate(() => demo.chart.getData().length), 100);
  await page.locator("#replay-step").click();
  assert.equal(await page.evaluate(() => demo.chart.getData().length), 101);
  await page.locator("#replay-stop").click();
  assert.equal(await page.evaluate(() => demo.chart.getData().length), 600);
  await page.locator("#linked").click();
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => demo.second.getData().length), 600);
  await page.evaluate(() =>
    demo.chart.setVisibleRange({
      from: demo.chart.getData()[450].time,
      to: demo.chart.getData()[550].time,
    }),
  );
  assert.deepEqual(
    await page.evaluate(() => demo.chart.getVisibleRange()),
    await page.evaluate(() => demo.second.getVisibleRange()),
  );
  await page.locator("#linked").click();
  await page.locator("#more").click();
  await page.locator("#save-layout").click();
  await page.locator("#load-layout").click();
  await page.locator("#more").click();
  await page.locator("#more").click();
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#snapshot").click();
  assert.equal(
    (await downloadPromise).suggestedFilename(),
    "malkari-chart.png",
  );
  await page.locator("#more").click();
  await page.locator('[data-panel="studies"]').click();
  await page.locator("#alert-price").fill("1234.56");
  await page.locator("#simulate").click();
  await page.waitForFunction(() => demo.chart.getData().length > 600);
  await page.locator("#simulate").click();
  assert.equal(await page.locator("#alert-price").inputValue(), "1234.56");
  await page.locator("#more").click();
  await page.locator("#csv-import").setInputFiles({
    name: "test.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "time,open,high,low,close,volume\n1700000000,10,12,9,11,100\n1700000300,11,13,10,12,150",
    ),
  });
  await page.waitForFunction(() => demo.chart.getData().length === 2);
  assert.match(await page.locator(".source-badge").textContent(), /LOCAL CSV/);
  assert.equal(await page.locator("#simulate").isDisabled(), true);
  await page.locator("#replay-start").click();
  await page.locator("#replay-stop").click();
  assert.equal(await page.locator("#simulate").isDisabled(), true);
  await page.locator("#more").click();
  await page.locator(".symbol").nth(3).click();
  assert.equal(
    await page.evaluate(() => demo.chart.getOptions().instrument),
    "AAPL",
  );
  await page.locator(".symbol").first().click();
  await page.locator('[data-panel="lens"]').click();
  // Public screenshot fixtures are screenshots of the running UI, not mockups.
  if (!process.env.DEMO_URL) {
    await page.evaluate(() => {
      demo.chart.addDrawing({
        id: "support",
        type: "horizontal",
        label: "STRUCTURE / SUPPORT",
        points: [
          {
            time: demo.chart.getData().at(-1).time,
            price: demo.chart.getData().at(-1).close * 0.985,
          },
        ],
        color: "#d5b77b",
      });
      demo.chart.resetView();
    });
    await page.mouse.move(15, 15);
    await page.evaluate(() =>
      document.querySelector("#toast").classList.remove("show"),
    );
    await page.waitForTimeout(350);
    await page.screenshot({
      path: "demo/shots/workspace-dark.png",
      fullPage: false,
    });
    await page.locator("#theme").click();
    await page.waitForTimeout(150);
    await page.screenshot({
      path: "demo/shots/workspace-light.png",
      fullPage: false,
    });
    await page.locator("#theme").click();
    await page.locator("#linked").click();
    await page.evaluate(() =>
      document.querySelector("#toast").classList.remove("show"),
    );
    await page.waitForTimeout(250);
    await page.screenshot({
      path: "demo/shots/linked-charts.png",
      fullPage: true,
    });
    await page.locator("#linked").click();
    await page.locator("#replay-start").click();
    await page.waitForTimeout(150);
    await page.screenshot({ path: "demo/shots/replay.png", fullPage: false });
    await page.locator("#replay-stop").click();
  }
  await page.evaluate(() =>
    document.querySelector("#toast").classList.remove("show"),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  if (!process.env.DEMO_URL)
    await page.screenshot({ path: "demo/shots/mobile.png", fullPage: true });
  await page.locator("#chart canvas").last().focus();
  await page.keyboard.press("+");
  const count = await page.locator("canvas").count();
  assert.equal(count, 2);
  const guide = await page.goto(
    new URL("guide.html", base.endsWith("/") ? base : base + "/").href,
  );
  assert.equal(guide.status(), 200);
  assert.ok(await page.locator("#feeds").count());
  assert.deepEqual(errors, []);
  console.log(
    "Browser checks passed: lifecycle, feed races, replay isolation, alerts, layouts, drawings, zoom, linked views, simulation, PNG and mobile.",
  );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.close();
}
