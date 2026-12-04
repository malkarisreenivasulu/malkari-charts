import { test } from "node:test";
import assert from "node:assert/strict";
import {
  studyCatalog,
  studyTypes,
  calculateStudy,
  StudyCache,
  TrendLensCache,
  analyzeTrend,
  aggregateBars,
  volumeProfile,
  analyzeFlow,
  validateTrades,
  analyzePayoff,
  expirationProfit,
} from "../src/index";
import { DrawingHistory } from "../src/drawings";
import { candleBuckets, plotIndices } from "../src/lod";
import type { Candle, Study } from "../src/types";
import type { OptionLeg } from "../src/options";
const fixture = (n = 150): Candle[] =>
  Array.from({ length: n }, (_, i) => {
    const close = 100 + Math.sin(i / 8) * 4 + i * 0.015,
      open = close + Math.cos(i / 7) * 0.4;
    return {
      time: Date.UTC(2026, 1, 1, 23, 30) / 1000 + i * 60,
      open,
      high: Math.max(open, close) + 1,
      low: Math.min(open, close) - 1,
      close,
      volume: i === 40 ? undefined : 100 + (i % 17),
    };
  });
function near(a: number | null, b: number | null, label = "") {
  if (a === null || b === null) assert.equal(a, b, label);
  else
    assert.ok(
      Math.abs(a - b) < 1e-8 * Math.max(1, Math.abs(b)),
      `${label}: ${a} != ${b}`,
    );
}
test("catalog has 40 unique, implemented study types with finite causal plots", () => {
  assert.equal(studyCatalog.length, 40);
  assert.equal(new Set(studyTypes).size, 40);
  const bars = fixture();
  for (const def of studyCatalog) {
    const full = calculateStudy(bars, { type: def.type });
    assert.ok(full.plots.length, def.type);
    for (const p of full.plots) assert.equal(p.values.length, bars.length);
    for (const n of [0, 1, 25, 80]) {
      const prefix = calculateStudy(bars.slice(0, n), { type: def.type });
      assert.deepEqual(
        prefix.plots.map((p) => p.values),
        full.plots.map((p) => p.values.slice(0, n)),
        def.type,
      );
    }
  }
});
test("new studies have hand-computed flat and directional fixtures", () => {
  const bars = Array.from({ length: 10 }, (_, i) => ({
    time: i * 60,
    open: 10 + i,
    high: 12 + i,
    low: 9 + i,
    close: 11 + i,
    volume: 100,
  }));
  const last = (type: Study["type"], period = 3) =>
    calculateStudy(bars, { type, period }).plots[0].values.at(-1)!;
  near(last("rma"), 18.058527663465936);
  near(last("momentum"), 3);
  near(last("williamsr"), -20);
  near(last("mfi"), 100);
  near(last("cmf"), 1 / 3);
  near(last("aroon"), 100);
  near(last("vwma"), 19);
  near(last("stddev"), Math.sqrt(2 / 3));
  near(last("zscore"), Math.sqrt(1.5));
  const flat = bars.map((b) => ({
    ...b,
    open: 10,
    high: 10,
    low: 10,
    close: 10,
  }));
  for (const type of ["mfi", "williamsr", "zscore", "choppiness"] as const) {
    const value = calculateStudy(flat, { type, period: 3 }).plots[0].values.at(
      -1,
    );
    near(value!, { mfi: 50, williamsr: -50, zscore: 0, choppiness: 100 }[type]);
  }
});
test("incremental studies match full reference after appends, repeated tail replacement and history eviction", () => {
  const source = fixture(100),
    cache = new StudyCache(),
    active: Candle[] = [];
  const types = [
    "sma",
    "ema",
    "wma",
    "rma",
    "rsi",
    "atr",
    "adx",
    "macd",
    "supertrend",
    "vwap",
    "obv",
  ] as const;
  for (let i = 0; i < source.length; i++) {
    active.push(source[i]);
    for (let revision = 0; revision < 3; revision++) {
      if (revision)
        active[active.length - 1] = {
          ...source[i],
          close: source[i].close + revision * 0.1,
        };
      for (const type of types) {
        const study = { id: type, type },
          incremental = cache.sync(active, study, "Asia/Kolkata"),
          reference = calculateStudy(active, study, "Asia/Kolkata");
        incremental.plots.forEach((plot, p) => {
          assert.equal(plot.values.length, active.length);
          plot.values.forEach((v, j) =>
            near(
              v,
              reference.plots[p].values[j],
              `${type}/${i}/${revision}/${j}`,
            ),
          );
        });
      }
    }
    if (i === 75) active.shift();
  }
  const changed = cache.sync(active, { id: "ema", type: "ema", period: 5 });
  assert.deepEqual(
    changed,
    calculateStudy(active, { id: "ema", type: "ema", period: 5 }),
  );
});
test("lens cursor exactly matches the available prefix, including flat prices and warm-up", () => {
  for (const bars of [
    fixture(70),
    fixture(70).map((b) => ({ ...b, open: 10, high: 10, low: 10, close: 10 })),
  ]) {
    const cache = new TrendLensCache();
    for (const index of [0, 12, 27, 50, 69])
      assert.deepEqual(
        cache.at(bars, index),
        analyzeTrend(bars.slice(0, index + 1)),
      );
  }
  assert.equal(analyzeTrend([]).regime, "warming-up");
  assert.equal(
    analyzeTrend(
      fixture(70).map((b) => ({
        ...b,
        open: 10,
        high: 10,
        low: 10,
        close: 10,
      })),
    ).bias,
    "balanced",
  );
});
test("higher resolution groups exclude incomplete tails and do not fabricate missing volume", () => {
  const bars = fixture(11),
    groups = aggregateBars(bars, 5);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].open, bars[0].open);
  assert.equal(groups[0].close, bars[4].close);
  assert.equal(groups[1].time, bars[9].time);
  const missing = bars.map((b, i) =>
    i === 2 ? { ...b, volume: undefined } : b,
  );
  assert.equal(aggregateBars(missing, 5)[0].volume, undefined);
  assert.throws(() => aggregateBars(bars, 1));
});
test("drawing history clones states, supports redo, and clears redo after a new edit", () => {
  const h = new DrawingHistory(),
    a = {
      id: "d",
      type: "trend" as const,
      points: [
        { time: 1, price: 10 },
        { time: 2, price: 12 },
      ],
    };
  h.record([]);
  const one = [a];
  h.record(one);
  a.points[0].price = 999;
  const prior = h.undo([]);
  assert.equal(prior[0].points[0].price, 10);
  const undone = h.undo(prior);
  assert.deepEqual(undone, []);
  assert.equal(h.redo([]).length, 1);
  h.record([]);
  assert.equal(h.status.canRedo, false);
});
test("pixel density reduction preserves OHLC extremes and study gap boundaries", () => {
  const bars = fixture(10000),
    buckets = candleBuckets(bars, 0, bars.length, 500);
  assert.ok(buckets.length <= 500);
  near(
    Math.max(...buckets.map((b) => b.bar.high)),
    Math.max(...bars.map((b) => b.high)),
  );
  near(
    Math.min(...buckets.map((b) => b.bar.low)),
    Math.min(...bars.map((b) => b.low)),
  );
  const values = bars.map((b) => b.close) as (number | null)[];
  values[12] = 1000;
  values[13] = null;
  values[14] = -100;
  const indices = plotIndices(values, 0, 10000, 500);
  assert.ok(
    indices.includes(12) && indices.includes(13) && indices.includes(14),
  );
  assert.ok(indices.length <= 3000);
});
test("trade-based profile conserves all volume; unknown side never becomes delta", () => {
  const trades = [
    { time: 1, price: 100.2, size: 50, side: "buy" as const },
    { time: 2, price: 101.2, size: 20, side: "unknown" as const },
    { time: 61, price: 102.2, size: 30, side: "sell" as const },
  ];
  const p = volumeProfile(trades, 1, 0.7);
  assert.equal(p.totalVolume, 100);
  assert.equal(p.classifiedVolume, 80);
  assert.equal(p.poc, 100.5);
  assert.equal(p.valueAreaLow, 100);
  assert.equal(p.valueAreaHigh, 102);
  assert.equal(
    p.levels.reduce((n, l) => n + l.delta, 0),
    20,
  );
  const flow = analyzeFlow(trades, { binSize: 1, barSeconds: 60 });
  assert.deepEqual(
    flow.bars.map((b) => b.cumulativeDelta),
    [50, 20],
  );
  assert.equal(flow.bars[0].unknown, 20);
  assert.equal(volumeProfile([], 1).poc, null);
  assert.throws(() => validateTrades([{ ...trades[0], size: 0 }]));
  assert.throws(() => validateTrades([...trades].reverse()));
  assert.throws(() => volumeProfile(trades, 0));
  assert.throws(() =>
    validateTrades([
      { ...trades[0], size: 1e308 },
      { ...trades[1], size: 1e308 },
    ]),
  );
});
const leg = (
  kind: "call" | "put",
  side: "long" | "short",
  strike: number,
  premium: number,
): OptionLeg => ({ kind, side, strike, premium, quantity: 1 });
test("long straddle/strangle expiry payoff, exact break-evens and unlimited short-call risk", () => {
  const straddle = [leg("call", "long", 100, 5), leg("put", "long", 100, 4)],
    a = analyzePayoff(straddle);
  assert.equal(a.maxLoss, 9);
  assert.equal(a.maxProfit, null);
  assert.deepEqual(a.breakEvens, [91, 109]);
  assert.equal(expirationProfit(straddle, 100), -9);
  assert.equal(expirationProfit(straddle, 120), 11);
  const strangle = analyzePayoff([
    leg("put", "long", 95, 3),
    leg("call", "long", 105, 2),
  ]);
  assert.deepEqual(strangle.breakEvens, [90, 110]);
  assert.equal(strangle.maxLoss, 5);
  const short = analyzePayoff([leg("call", "short", 100, 5)]);
  assert.equal(short.maxLoss, null);
  assert.equal(short.maxProfit, 5);
  assert.equal(short.upsideSlope, -1);
});
test("defined-risk spreads and condor calculate global extrema beyond the plotting window", () => {
  const spread = analyzePayoff(
    [leg("call", "long", 100, 6), leg("call", "short", 110, 2)],
    { from: 99, to: 101 },
  );
  assert.equal(spread.maxLoss, 4);
  assert.equal(spread.maxProfit, 6);
  assert.deepEqual(spread.breakEvens, [104]);
  const condor = analyzePayoff([
    leg("put", "long", 80, 1),
    leg("put", "short", 90, 3),
    leg("call", "short", 110, 3),
    leg("call", "long", 120, 1),
  ]);
  assert.equal(condor.maxProfit, 4);
  assert.equal(condor.maxLoss, 6);
  assert.deepEqual(condor.breakEvens, [86, 114]);
  assert.throws(() => analyzePayoff([]));
  assert.throws(() =>
    analyzePayoff([{ ...leg("put", "long", 100, 1), quantity: 0 }]),
  );
});

test("range indexes match brute-force extrema across replacements, nulls and dense windows", async () => {
  const { RangeIndex, CandleRanges } = await import("../src/ranges");
  const values: (number | null)[] = Array.from({ length: 1000 }, (_, i) =>
      i % 17 === 0 ? null : Math.sin(i) * 30,
    ),
    index = new RangeIndex();
  index.reset(values.length, (i) => values[i]);
  for (const [a, b] of [
    [0, 1000],
    [23, 333],
    [999, 1000],
    [0, 1],
    [100, 101],
  ]) {
    const w = values.slice(a, b).filter((n): n is number => n !== null);
    assert.deepEqual(
      index.query(a, b),
      w.length ? [Math.min(...w), Math.max(...w)] : null,
    );
  }
  values[999] = 99;
  index.update(999, 99);
  assert.equal(index.query(900, 1000)![1], 99);
  const bars = fixture(100),
    ranges = new CandleRanges();
  ranges.sync(bars);
  bars[99] = { ...bars[99], high: 200 };
  ranges.sync(bars);
  assert.equal(ranges.high.query(0, 100)![1], 200);
});
