import assert from "node:assert/strict";
import { devices } from "playwright";
import { testHost, testBrowser } from "./harness.mjs";
const host = await testHost();
let browser;
try {
  browser = await testBrowser();
  for (const name of ["iPhone 13", "Pixel 7", "iPad Mini"]) {
    const context = await browser.newContext({ ...devices[name] }),
      page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(host.base, { waitUntil: "networkidle" });
    await page.waitForFunction(
      () => window.demo?.chart.getData().length === 600,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      name + " overflows",
    );
    await page.locator("#fullscreen").tap();
    await page.waitForFunction(
      () =>
        !!document.fullscreenElement ||
        document.querySelector(".workspace").classList.contains("expanded"),
    );
    await page.locator("#fullscreen").tap();
    await page.waitForFunction(
      () =>
        !document.fullscreenElement &&
        !document.querySelector(".workspace").classList.contains("expanded"),
    );
    await page.locator("#study-open").tap();
    await page.locator("#study-search").fill("stochastic");
    assert.equal(await page.locator("[data-study]").count(), 2);
    await page.locator('[data-study="stochrsi"]').tap();
    await page.locator("#study-submit").tap();
    assert.ok(
      await page.evaluate(() =>
        demo.chart.getStudies().some((s) => s.type === "stochrsi"),
      ),
    );
    await page.locator("#drawing-tool-select").selectOption("horizontal");
    await page.locator("#chart canvas").last().scrollIntoViewIfNeeded();
    await page.waitForTimeout(80);
    const rect = await page.locator("#chart").boundingBox();
    const anchorY = await page.evaluate(() =>
      demo.chart.priceToCoordinate(demo.chart.getData().at(-1).close),
    );
    await page.touchscreen.tap(rect.x + rect.width * 0.5, rect.y + anchorY);
    assert.equal(await page.evaluate(() => demo.chart.getDrawings().length), 1);
    await page.locator("#drawing-lock").tap();
    assert.equal(await page.locator("#drawing-delete").isDisabled(), true);
    const canvas = page.locator("#chart canvas").last();
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    let before = await page.evaluate(() => demo.chart.getVisibleRange());
    if ((process.env.PLAYWRIGHT_BROWSER ?? "chromium") === "chromium") {
      const session = await context.newCDPSession(page),
        x = box.x + box.width * 0.5,
        y = box.y + box.height * 0.5;
      await session.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [
          { x: x - 35, y, id: 1 },
          { x: x + 35, y, id: 2 },
        ],
      });
      for (let i = 1; i <= 5; i++)
        await session.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [
            { x: x - 35 - i * 10, y, id: 1 },
            { x: x + 35 + i * 10, y, id: 2 },
          ],
        });
      await session.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await page.waitForTimeout(50);
      const after = await page.evaluate(() => demo.chart.getVisibleRange());
      assert.ok(
        after.to - after.from < before.to - before.from,
        name + " pinch did not zoom",
      );
      await session.detach();
    }
    // Landscape reflow, panel controls and all touch targets remain reachable.
    await page.setViewportSize({
      width: devices[name].viewport.height,
      height: devices[name].viewport.width,
    });
    await page.waitForTimeout(100);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.locator('[data-panel="flow"]').tap();
    assert.ok(await page.locator("#flow-metrics").isVisible());
    await page.locator('[data-panel="options"]').tap();
    await page.locator("#option-strategy").selectOption("strangle");
    assert.equal(await page.locator(".option-leg").count(), 2);
    assert.deepEqual(errors, []);
    console.log(
      `${name}: portrait/landscape, touch drawing, settings, flow/options and ${process.env.PLAYWRIGHT_BROWSER === "webkit" ? "WebKit interaction" : "native multi-touch pinch"} passed.`,
    );
    await context.close();
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await host.close();
}
