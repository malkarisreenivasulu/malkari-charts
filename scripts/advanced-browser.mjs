import assert from "node:assert/strict";
import { testHost, testBrowser } from "./harness.mjs";
const host = await testHost();
let browser;
try {
  browser = await testBrowser();
  const page = await browser.newPage({
      viewport: { width: 1600, height: 1150 },
    }),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(host.base, { waitUntil: "networkidle" });
  await page.waitForFunction(() => window.demo?.chart.getData().length === 600);
  // Search, categories, favorites, type-specific inputs, transactional editing.
  await page.locator("#study-open").click();
  await page.locator("#study-search").fill("money flow");
  assert.equal(await page.locator("[data-study]").count(), 2);
  await page.locator('[data-study="mfi"]').click();
  assert.equal(await page.locator("#study-period").inputValue(), "14");
  assert.equal(await page.locator('[data-param="fast"]').isVisible(), false);
  await page
    .locator('.favorite[aria-label="Favorite Money Flow Index"]')
    .click();
  await page.locator("#study-category").selectOption("favorites");
  assert.equal(await page.locator("[data-study]").count(), 1);
  await page.locator("#study-submit").click();
  assert.ok(
    await page.evaluate(() =>
      demo.chart.getStudies().some((s) => s.type === "mfi"),
    ),
  );
  await page.locator('[data-panel="studies"]').click();
  await page
    .getByRole("button", { name: "Edit Money Flow Index", exact: true })
    .click();
  await page.locator("#study-period").fill("7");
  await page.locator("#study-submit").click();
  assert.equal(
    await page.evaluate(
      () => demo.chart.getStudies().find((s) => s.type === "mfi").period,
    ),
    7,
  );
  await page
    .getByRole("button", { name: "Toggle Money Flow Index", exact: true })
    .click();
  assert.equal(
    await page.evaluate(
      () => demo.chart.getStudies().find((s) => s.type === "mfi").visible,
    ),
    false,
  );
  await page
    .getByRole("button", { name: "Remove Money Flow Index", exact: true })
    .click();
  // Draw via actual canvas input, edit whole object and an anchor, undo/redo, lock and style.
  await page.locator("#drawing-tool-select").selectOption("trend");
  const bounds = await page.locator("#chart").boundingBox();
  await page.mouse.click(bounds.x + 180, bounds.y + 110);
  await page.mouse.click(bounds.x + 390, bounds.y + 170);
  await page.waitForTimeout(80);
  assert.equal(await page.evaluate(() => demo.chart.getDrawings().length), 1);
  await page.locator("#drawing-label").fill("Research line");
  await page.locator("#drawing-label").press("Tab");
  await page.locator("#drawing-dash").selectOption("dashed");
  await page.locator("#drawing-width").selectOption("3");
  let drawing = await page.evaluate(() => demo.chart.getSelectedDrawing());
  assert.equal(drawing.label, "Research line");
  assert.equal(drawing.lineWidth, 3);
  const position = await page.evaluate(() => {
    const d = demo.chart.getSelectedDrawing(),
      p = d.points[0];
    return {
      x: demo.chart.timeToCoordinate(p.time),
      y: demo.chart.priceToCoordinate(p.price),
    };
  });
  const updatedBox = await page.locator("#chart").boundingBox();
  await page.mouse.move(updatedBox.x + position.x, updatedBox.y + position.y);
  await page.mouse.down();
  await page.mouse.move(
    updatedBox.x + position.x + 35,
    updatedBox.y + position.y + 24,
    { steps: 5 },
  );
  await page.mouse.up();
  const edited = await page.evaluate(() => demo.chart.getSelectedDrawing());
  assert.notDeepEqual(edited.points, drawing.points);
  await page.locator("#undo").click();
  assert.deepEqual(
    await page.evaluate(() => demo.chart.getDrawings()[0].points),
    drawing.points,
  );
  await page.locator("#redo").click();
  assert.deepEqual(
    await page.evaluate(() => demo.chart.getDrawings()[0].points),
    edited.points,
  );
  await page.evaluate(() =>
    demo.chart.selectDrawing(demo.chart.getDrawings()[0].id),
  );
  await page.locator("#drawing-lock").click();
  assert.equal(
    await page.evaluate(() => demo.chart.getSelectedDrawing().locked),
    true,
  );
  assert.equal(await page.locator("#drawing-delete").isDisabled(), true);
  await page.locator("#drawing-lock").click();
  if (!process.env.DEMO_URL) {
    await page.evaluate(() =>
      document.querySelector("#toast").classList.remove("show"),
    );
    await page.screenshot({ path: "demo/shots/drawing-editor.png" });
  }
  await page.locator("#drawing-delete").click();
  assert.equal(await page.evaluate(() => demo.chart.getDrawings().length), 0);
  // Profile conservation and historical replay boundaries. This is not inferred OHLC volume.
  await page.locator('[data-panel="flow"]').click();
  const flow = await page.evaluate(() => demo.chart.getFlowSnapshot());
  assert.ok(flow.tradeCount > 0);
  assert.equal(
    await page.evaluate(() => {
      const before = demo.chart.getFlowSnapshot();
      let rejected = false;
      try {
        demo.chart.setTradeData(
          [{ time: before.from, price: 3000, size: 1, side: "buy" }],
          { binSize: 1e-15, barSeconds: 300 },
        );
      } catch {
        rejected = true;
      }
      return (
        rejected &&
        demo.chart.getFlowSnapshot().tradeCount === before.tradeCount
      );
    }),
    true,
  );
  assert.equal(
    flow.profile.levels.reduce((s, l) => s + l.volume, 0),
    flow.profile.totalVolume,
  );
  assert.equal(
    flow.profile.levels.reduce((s, l) => s + l.buy + l.sell, 0),
    flow.profile.classifiedVolume,
  );
  await page.locator("#replay-start").click();
  const replayFlow = await page.evaluate(() => ({
    flow: demo.chart.getFlowSnapshot(),
    last: demo.chart.getData().at(-1).time,
  }));
  assert.ok(replayFlow.flow.to < replayFlow.last + 300);
  await page.locator("#replay-stop").click();
  await page.locator("#chart-type").selectOption("footprint");
  await page.waitForTimeout(100);
  assert.equal(
    await page.evaluate(() => demo.chart.getOptions().type),
    "footprint",
  );
  assert.ok(
    await page.evaluate(() => {
      const r = demo.chart.getVisibleRange();
      return (r.to - r.from) / 300 < 20;
    }),
  );
  if (!process.env.DEMO_URL) {
    await page.evaluate(() =>
      document.querySelector("#toast").classList.remove("show"),
    );
    await page.screenshot({ path: "demo/shots/footprint.png" });
  }
  await page.locator("#chart-type").selectOption("candlestick");
  // Evidence cursor uses only that timestamp's prefix.
  await page.locator('[data-panel="lens"]').click();
  await page.locator("#lens-cursor").check();
  const lens = await page.evaluate(() => {
    const b = demo.chart.getData(),
      time = b[50].time;
    return {
      cached: demo.chart.getTrendLens(time),
      reference: MalkariCharts.analyzeTrend(b.slice(0, 51)),
    };
  });
  assert.deepEqual(lens.cached, lens.reference);
  await page.locator("#lens-cursor").uncheck();
  // Options templates and an uncovered short-call position must expose unbounded loss.
  await page.locator('[data-panel="options"]').click();
  await page.locator("#option-strategy").selectOption("strangle");
  assert.equal(await page.locator(".option-leg").count(), 2);
  assert.match(await page.locator("#option-risk").textContent(), /bounded/);
  await page.getByRole("button", { name: "Remove leg 1", exact: true }).click();
  await page.getByLabel("Leg 1 side", { exact: true }).selectOption("short");
  assert.match(
    await page.locator("#option-risk").textContent(),
    /UNBOUNDED LOSS/,
  );
  assert.match(
    await page.locator("#option-metrics").textContent(),
    /UNBOUNDED/,
  );
  await page.locator("#option-strategy").selectOption("straddle");
  // Real feature screenshots, with exact feature state visible.
  if (!process.env.DEMO_URL) {
    await page.evaluate(() =>
      document.querySelector("#toast").classList.remove("show"),
    );
    await page.screenshot({ path: "demo/shots/options-lab.png" });
    await page.locator('[data-panel="flow"]').click();
    await page.screenshot({ path: "demo/shots/order-flow.png" });
    await page.locator('[data-panel="lens"]').click();
    await page.screenshot({ path: "demo/shots/evidence-lens.png" });
    await page.locator("#study-open").click();
    await page.locator("#study-search").fill("");
    await page.locator("#study-category").selectOption("all");
    await page.screenshot({ path: "demo/shots/indicator-library.png" });
    await page.locator("#close-dialog").click();
  }
  const examples = await page.goto(new URL("examples.html", host.base).href, {
    waitUntil: "networkidle",
  });
  assert.equal(examples.status(), 200);
  await page.waitForFunction(
    () => window.examples?.drawing.getDrawings().length === 2,
  );
  await page.locator("#example-strangle").click();
  assert.match(await page.locator("#payoff-status").textContent(), /24180 \/ 25820/);
  await page.locator("#example-load").click();
  await page.waitForFunction(
    () => window.examples.performanceChart?.getData().length === 100000,
  );
  await page.waitForFunction(() =>
    document
      .querySelector("#performance-status")
      .textContent.includes("source bars"),
  );
  assert.match(
    await page.locator("#performance-status").textContent(),
    /source bars/,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Advanced browser checks passed: searchable library, favorites, inputs, drawing edits/undo/lock, exact trade profile, replay, evidence, options risk and 100k example.",
  );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await host.close();
}
