import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateBar,
  validateBars,
  heikinAshi,
  renko,
  parseCSV,
  toCSV,
  validateLayout,
  validatePoints,
} from "../src/index";
const b = {
  time: 1700000000,
  open: 10,
  high: 12,
  low: 9,
  close: 11,
  volume: 100,
};
test("bars are cloned; malformed OHLC, time, volume and ordering are rejected", () => {
  assert.deepEqual(validateBar(b), b);
  assert.notEqual(validateBar(b), b);
  for (const change of [
    { close: 13 },
    { low: 11 },
    { high: 8 },
    { open: NaN },
    { close: Infinity },
    { volume: -1 },
    { volume: NaN },
    { time: -1 },
    { time: 1.5 },
    { close: 0 },
  ])
    assert.throws(() => validateBar({ ...b, ...change }));
  assert.throws(() => validateBars([b, b]));
  assert.throws(() => validateBars([{ ...b, time: b.time + 1 }, b]));
  assert.deepEqual(validateBars([]), []);
});
test("numeric CSV round trip preserves absent volume and rejects ambiguous formats", () => {
  const rows = [b, { ...b, time: b.time + 1, volume: undefined }];
  assert.deepEqual(parseCSV(toCSV(rows)), [
    b,
    { time: b.time + 1, open: 10, high: 12, low: 9, close: 11 },
  ]);
  for (const text of [
    "time,open,high,low,close\n1,,2,1,2",
    "time,open,high,low,close\n1,1,2,1,2,9",
    "time,open,high,low,close,time\n1,1,2,1,2,1",
    "date,open,high,low,close\n2026,1,2,1,2",
  ])
    assert.throws(() => parseCSV(text));
});
test("Heikin Ashi is derived without mutating the source", () => {
  const second = {
    ...b,
    time: b.time + 1,
    open: 11,
    high: 14,
    low: 10,
    close: 13,
  };
  const result = heikinAshi([b, second]);
  assert.equal(result[0].open, 10.5);
  assert.equal(result[0].close, 10.5);
  assert.equal(result[1].open, 10.5);
  assert.equal(result[1].close, 12);
  assert.equal(b.open, 10);
});
test("close-only Renko enforces brick budget and never fabricates volume", () => {
  const result = renko([b, { ...b, time: b.time + 1, close: 15, high: 16 }], 1);
  assert.deepEqual(
    result.map((x) => [x.open, x.close]),
    [
      [11, 12],
      [12, 13],
      [13, 14],
      [14, 15],
    ],
  );
  assert.ok(result.every((x) => x.volume === undefined));
  assert.throws(() =>
    renko([b, { ...b, close: 10000000, high: 10000000 }], 0.0001),
  );
  assert.throws(() => renko([b], 0));
});
test("layouts validate schema, limits and unique IDs", () => {
  const layout = {
    version: 1 as const,
    options: {},
    studies: [{ id: "ema", type: "ema" as const }],
    drawings: [],
    alerts: [],
  };
  assert.equal(validateLayout(layout).version, 1);
  assert.throws(() => validateLayout({ ...layout, version: 2 } as any));
  assert.throws(() =>
    validateLayout({
      ...layout,
      studies: [...layout.studies, ...layout.studies],
    }),
  );
  assert.throws(() =>
    validateLayout({
      ...layout,
      drawings: [{ id: "d", type: "trend", points: [{ time: 1, price: 10 }] }],
    }),
  );
  assert.throws(() =>
    validatePoints([
      { time: 1, value: 1 },
      { time: 1, value: 2 },
    ]),
  );
});
