import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sma,
  ema,
  wma,
  hma,
  rsi,
  adx,
  atr,
  supertrend,
  vwap,
  bollinger,
  macd,
  stochastic,
  obv,
  cci,
  roc,
  donchian,
  calculateStudy,
  studyTypes,
} from "../src/index";
const bars = (n = 100) =>
  Array.from({ length: n }, (_, i) => ({
    time: 1700000000 + i * 300,
    open: 100 + i,
    high: 102 + i,
    low: 99 + i,
    close: 101 + i,
    volume: 100 + i,
  }));
const close = (a: number | null, b: number) =>
  assert.ok(a !== null && Math.abs(a - b) < 1e-9, `${a} != ${b}`);
test("rolling and seeded moving averages match hand-computed fixtures", () => {
  assert.deepEqual(sma([1, 2, 3, 4, 5], 3), [null, null, 2, 3, 4]);
  assert.deepEqual(ema([1, 2, 3, 8], 3), [null, null, 2, 5]);
  close(wma([1, 2, 3], 3)[2], 14 / 6);
  assert.deepEqual(sma([1, null, 3, 4, 5], 3), [null, null, null, null, 4]);
  assert.deepEqual(ema([1, 2, null, 4, 5, 6], 2), [
    null,
    1.5,
    null,
    null,
    4.5,
    5.5,
  ]);
  assert.equal(hma([1, 2, 3, 4, 5], 4).length, 5);
});
test("RSI warm-up and flat/up/down edge conventions", () => {
  assert.deepEqual(rsi([3, 3, 3, 3], 2), [null, null, 50, 50]);
  assert.deepEqual(rsi([1, 2, 3, 4], 2), [null, null, 100, 100]);
  assert.deepEqual(rsi([4, 3, 2, 1], 2), [null, null, 0, 0]);
  assert.deepEqual(rsi([], 14), []);
});
test("Wilder ATR and ADX directional fixture", () => {
  const b = bars(10);
  assert.deepEqual(atr(b, 3).slice(0, 5), [null, null, 3, 3, 3]);
  const a = adx(b, 3);
  assert.deepEqual(a.adx.slice(0, 7), [null, null, null, null, null, 100, 100]);
  close(a.plus[3], 100 / 3);
  close(a.minus[3], 0);
  const flat = b.map((x) => ({ ...x, open: 5, high: 5, low: 5, close: 5 }));
  assert.equal(adx(flat, 3).adx[5], 0);
  assert.deepEqual(adx([], 14), { adx: [], plus: [], minus: [] });
});
test("Supertrend uses Wilder bands and changes direction after a crossing", () => {
  const b = bars(6);
  assert.deepEqual(supertrend(b, 2, 1).line, [
    null,
    104.5,
    104.5,
    104.5,
    101.5,
    102.5,
  ]);
  const flat = b.map((x) => ({ ...x, open: 1, high: 10, low: 0.1, close: 1 }));
  assert.ok(
    supertrend(flat, 2, 3).line.every((x) => x === null || Number.isFinite(x)),
  );
});
test("VWAP resets in the declared timezone; unknown volume invalidates the session", () => {
  const day = Date.UTC(2026, 0, 1, 18, 20) / 1000;
  const b = [0, 600, 1200].map((d, i) => ({
    time: day + d,
    open: 10 + i,
    high: 10 + i,
    low: 10 + i,
    close: 10 + i,
    volume: 100,
  }));
  assert.deepEqual(vwap(b, "Asia/Kolkata"), [10, 11, 11.5]);
  assert.deepEqual(vwap(b, "UTC"), [10, 10.5, 11]);
  assert.deepEqual(vwap([{ ...b[0], volume: undefined }, b[1], b[2]], "UTC"), [
    null,
    null,
    null,
  ]);
  assert.deepEqual(vwap([{ ...b[0], volume: 0 }]), [null]);
  assert.throws(() => vwap(b, "invalid/timezone"));
});
test("bands, oscillators and missing-volume conventions", () => {
  const bb = bollinger([1, 2, 3], 3, 2);
  close(bb.middle[2], 2);
  close(bb.upper[2], 2 + 2 * Math.sqrt(2 / 3));
  assert.equal(
    macd(bars().map((x) => x.close)).signal.findIndex((x) => x !== null),
    33,
  );
  close(stochastic(bars(5), 3, 2).k[2], 80);
  assert.deepEqual(obv(bars(3)), [0, 101, 203]);
  assert.deepEqual(
    obv([{ ...bars(3)[0], volume: undefined }, ...bars(3).slice(1)]),
    [null, null, null],
  );
  close(cci(bars(3), 3)[2], 100);
  close(roc([10, 11, 12], 2)[2], 20);
  assert.deepEqual(donchian(bars(3), 3), {
    upper: [null, null, 104],
    lower: [null, null, 99],
    middle: [null, null, 101.5],
  });
});
test("every study is causal and emits finite values or explicit warm-up nulls", () => {
  const data = bars();
  for (const type of studyTypes) {
    const full = calculateStudy(data, { type });
    for (const n of [0, 1, 15, 35, 60]) {
      const prefix = calculateStudy(data.slice(0, n), { type });
      assert.deepEqual(
        prefix.plots.map((p) => p.values),
        full.plots.map((p) => p.values.slice(0, n)),
        type,
      );
    }
    for (const p of full.plots) {
      assert.equal(p.values.length, data.length);
      assert.ok(
        p.values.every((v) => v === null || Number.isFinite(v)),
        type,
      );
    }
  }
});
test("invalid indicator parameters fail explicitly", () => {
  for (const period of [0, 1, 501, NaN, 2.5])
    assert.throws(() => calculateStudy(bars(), { type: "ema", period }));
  assert.throws(() =>
    calculateStudy(bars(), { type: "macd", fast: 26, slow: 12 }),
  );
  assert.throws(() =>
    calculateStudy(bars(), { type: "supertrend", multiplier: -1 }),
  );
});
