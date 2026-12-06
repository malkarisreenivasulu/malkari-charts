import test from "node:test";
import assert from "node:assert/strict";
import {
  connectFeed,
  disconnectFeed,
  getFeedState,
  sessionAt,
  nextSessionTime,
  aggregateSessionBars,
  auditBars,
  NSE_REGULAR_SESSION,
  normalizeKiteHistory,
  normalizeXtsHistory,
  validateMarkers,
} from "../src/index.js";
const b = {
  time: 1700000000,
  open: 100,
  high: 102,
  low: 99,
  close: 101,
  volume: 20,
};
function fake() {
  let bars: any[] = [];
  const listeners = new Map<string, Set<Function>>();
  return {
    setOptions() {},
    setData(v: any[]) {
      if (!Array.isArray(v)) throw Error("bad");
      bars = v.map((x) => ({ ...x }));
    },
    getData() {
      return bars.map((x) => ({ ...x }));
    },
    clearTradeData() {},
    update(v: any) {
      if (!v || !Number.isFinite(v.close) || v.time < bars.at(-1)?.time)
        throw Error("bad update");
      bars.push({ ...v });
    },
    on(k: string, f: Function) {
      const s = listeners.get(k) ?? new Set();
      s.add(f);
      listeners.set(k, s);
      return () => s.delete(f);
    },
    destroy() {
      for (const f of listeners.get("destroy") ?? []) f();
    },
  } as any;
}
test("feed cancellation settles even if history ignores AbortSignal; late failures are ignored", async () => {
  const c = fake();
  let reject!: (e: Error) => void;
  const old = connectFeed(
    c,
    { history: () => new Promise((_, r) => (reject = r)) },
    { symbol: "OLD", interval: "5m" },
  );
  await Promise.resolve();
  const stop = await connectFeed(
    c,
    { history: async () => [b] },
    { symbol: "NEW", interval: "5m" },
  );
  await old;
  reject(Error("stale provider failure"));
  assert.equal(c.getData()[0].close, 101);
  assert.equal(getFeedState(c)?.symbol, "NEW");
  stop();
});
test("history timeout is bounded and provides a sanitized diagnostic code", async () => {
  const c = fake();
  await assert.rejects(
    connectFeed(
      c,
      { history: () => new Promise(() => {}) },
      { symbol: "INFY", interval: "day" },
      { historyTimeoutMs: 5 },
    ),
  );
  assert.equal(getFeedState(c)?.error, "history-timeout");
  assert.equal(getFeedState(c)?.phase, "disconnected");
});
test("throwing unsubscribe and host status callbacks cannot block a replacement feed", async () => {
  const c = fake();
  await connectFeed(
    c,
    {
      history: async () => [b],
      subscribe: () => () => {
        throw Error("provider cleanup");
      },
    },
    { symbol: "OLD", interval: "day" },
    {
      onState: () => {
        throw Error("host");
      },
    },
  );
  await connectFeed(
    c,
    { history: async () => [b] },
    { symbol: "RELIANCE", interval: "day" },
  );
  assert.equal(getFeedState(c)?.phase, "ready");
  disconnectFeed(c);
  disconnectFeed(c);
});
test("malformed streaming data disconnects without mutating candles or throwing from callback", async () => {
  const c = fake();
  let deliver: any,
    stops = 0;
  await connectFeed(
    c,
    {
      history: async () => [b],
      subscribe: (_r, cb) => {
        deliver = cb;
        return () => stops++;
      },
    },
    { symbol: "SBIN", interval: "minute" },
  );
  assert.doesNotThrow(() => deliver({ ...b, close: NaN }));
  assert.equal(stops, 1);
  assert.equal(c.getData().length, 1);
  assert.equal(getFeedState(c)?.error, "invalid-update");
  deliver({ ...b, time: b.time + 1 });
  assert.equal(c.getData().length, 1);
});
test("destroy cancels history and prevents subscriptions; feed state snapshots are detached", async () => {
  const c = fake();
  let subscribed = 0;
  const pending = connectFeed(
    c,
    {
      history: () => new Promise(() => {}),
      subscribe: () => {
        subscribed++;
        return () => {};
      },
    },
    { symbol: "TCS", interval: "day" },
  );
  c.destroy();
  await pending;
  assert.equal(subscribed, 0);
  const state = getFeedState(c)!;
  state.symbol = "MUTATED";
  assert.equal(getFeedState(c)?.symbol, "TCS");
});
const open = Date.UTC(2026, 9, 16, 3, 45) / 1000,
  calendar = { ...NSE_REGULAR_SESSION, closedDates: ["2026-10-19"] };
test("India regular sessions exclude weekends, closures and outside hours; overrides are explicit", () => {
  assert.equal(sessionAt(open)!.open, open);
  assert.equal(sessionAt(open)!.close - open, 22500);
  assert.equal(
    nextSessionTime(open + 22440, 60, calendar),
    Date.UTC(2026, 9, 20, 3, 45) / 1000,
  );
  const special = {
    ...calendar,
    overrides: { "2026-10-18": { openMinute: 1080, closeMinute: 1140 } },
  };
  assert.ok(sessionAt(Date.UTC(2026, 9, 18, 13, 0) / 1000, special));
  assert.throws(() =>
    sessionAt(open, { ...calendar, openMinute: 1000, closeMinute: 900 }),
  );
});
test("calendar aggregation anchors to 09:15 IST, excludes holes and does not cross overnight", () => {
  const rows = Array.from({ length: 6 }, (_, i) => ({
    ...b,
    time: open + i * 300,
  }));
  const out = aggregateSessionBars(rows, 300, 900);
  assert.equal(out.length, 2);
  assert.equal(out[0].time, open);
  assert.equal(out[0].volume, 60);
  assert.equal(
    aggregateSessionBars(
      rows.filter((_, i) => i !== 1),
      300,
      900,
    ).length,
    1,
  );
  assert.equal(
    aggregateSessionBars(
      [...rows.slice(0, 2), { ...b, time: open + 86400 * 3 }],
      300,
      900,
    ).length,
    0,
  );
});
test("quality distinguishes intraday holes from overnight closure, and daily labels are not intraday opens", () => {
  const q = auditBars(
    [
      { ...b, time: open },
      { ...b, time: open + 600 },
      { ...b, time: open + 86400 * 3 },
    ],
    300,
    NSE_REGULAR_SESSION,
  );
  assert.equal(q.missingSlots, 1);
  assert.equal(q.outOfSession, 0);
  assert.equal(
    auditBars([{ ...b, time: open + 40000 }], 300, NSE_REGULAR_SESSION)
      .outOfSession,
    1,
  );
  assert.equal(
    auditBars([{ ...b, time: open - 33300 }], 86400, NSE_REGULAR_SESSION)
      .misaligned,
    0,
  );
});
test("Kite offsets normalize to UTC seconds, XTS pipe rows validate, ambiguous dates reject", () => {
  const t = Date.UTC(2026, 10, 30, 3, 45) / 1000;
  assert.equal(
    normalizeKiteHistory({
      data: { candles: [["2026-11-30T09:15:00+05:30", 100, 102, 99, 101, 20]] },
    })[0].time,
    t,
  );
  assert.deepEqual(
    normalizeXtsHistory({
      result: { dataReponse: `${t}|100|102|99|101|20|0,` },
    }),
    [{ ...b, time: t }],
  );
  assert.throws(() =>
    normalizeKiteHistory([["2026-11-30 09:15:00", 100, 102, 99, 101, 20]]),
  );
  assert.throws(() => normalizeXtsHistory("1|100|99|99|102|3"));
});
test("marker validation is bounded, deterministic and strips unrelated properties", () => {
  const rows = validateMarkers([
    {
      id: "event",
      time: open,
      position: "above",
      text: "Synthetic event",
      secret: "unused",
    } as any,
  ]);
  assert.equal("secret" in rows[0], false);
  assert.throws(() => validateMarkers([...rows, ...rows]));
});
