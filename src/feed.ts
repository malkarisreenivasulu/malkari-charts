import type {
  DataFeed,
  FeedRequest,
  Candle,
  FeedState,
  FeedConnectionOptions,
} from "./types.js";
import type { FinancialChart } from "./chart.js";
const connections = new WeakMap<FinancialChart, () => void>();
const states = new WeakMap<FinancialChart, FeedState>();
/** Last connection state, detached from the host/credentials. */
export function getFeedState(chart: FinancialChart): FeedState | null {
  const state = states.get(chart);
  return state ? { ...state } : null;
}
/** Cancelable, bounded history handoff. Updates must be full candles, never volume deltas. */
export async function connectFeed(
  chart: FinancialChart,
  feed: DataFeed,
  request: Omit<FeedRequest, "signal">,
  options: FeedConnectionOptions = {},
): Promise<() => void> {
  if (
    !request ||
    typeof request.symbol !== "string" ||
    !request.symbol.trim() ||
    request.symbol.length > 120 ||
    typeof request.interval !== "string" ||
    !request.interval.trim() ||
    request.interval.length > 30
  )
    throw new TypeError("Feed requires a bounded symbol and interval.");
  const timeout = options.historyTimeoutMs ?? 30000;
  if (!Number.isFinite(timeout) || timeout < 0 || timeout > 300000)
    throw new RangeError("History timeout must be 0–300000 ms.");
  connections.get(chart)?.();
  const controller = new AbortController();
  let active = true,
    unsubscribe: (() => void) | undefined,
    removeDestroy: (() => void) | undefined;
  let state: FeedState = {
    phase: "loading",
    symbol: request.symbol,
    interval: request.interval,
    historyBars: 0,
    updates: 0,
    lastBarTime: null,
  };
  const publish = (patch: Partial<FeedState>) => {
    if (connections.get(chart) !== disconnect) return;
    state = { ...state, ...patch };
    states.set(chart, { ...state });
    try {
      options.onState?.({ ...state });
    } catch {
      /* Host callbacks must not interrupt cleanup/data delivery. */
    }
  };
  const stopSubscription = (fn: (() => void) | undefined) => {
    try {
      fn?.();
    } catch {
      publish({ phase: "error", error: "unsubscribe-failed" });
    }
  };
  const disconnect = () => {
    if (!active) return;
    active = false;
    controller.abort();
    try {
      removeDestroy?.();
    } finally {
      const stop = unsubscribe;
      unsubscribe = undefined;
      stopSubscription(stop);
      publish({ phase: "disconnected" });
      if (connections.get(chart) === disconnect) connections.delete(chart);
    }
  };
  connections.set(chart, disconnect);
  let timedOut = false;
  try {
    removeDestroy = chart.on("destroy", disconnect);
    publish({ phase: "loading" });
    if (!active) return disconnect;
    chart.setOptions({ instrument: request.symbol });
    chart.setData([]);
    chart.clearTradeData();
    let timer: ReturnType<typeof setTimeout> | undefined,
      removeAbort = () => {};
    const cancel = new Promise<never>((_, reject) => {
      const aborted = () => reject(new Error("Feed history canceled."));
      controller.signal.addEventListener("abort", aborted, { once: true });
      removeAbort = () =>
        controller.signal.removeEventListener("abort", aborted);
      if (timeout)
        timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeout);
    });
    let bars: Candle[];
    try {
      bars = await Promise.race([
        Promise.resolve().then(() =>
          feed.history({ ...request, signal: controller.signal }),
        ),
        cancel,
      ]);
    } finally {
      clearTimeout(timer);
      removeAbort();
    }
    if (!active) return disconnect;
    chart.setData(bars);
    publish({
      historyBars: chart.getData().length,
      lastBarTime: bars.at(-1)?.time ?? null,
    });
    if (!active) return disconnect;
    if (feed.subscribe) {
      const stop = feed.subscribe(
        { ...request, signal: controller.signal },
        (bar, opts) => {
          if (!active) return;
          try {
            chart.update(bar, opts);
            publish({
              phase: "streaming",
              updates: state.updates + 1,
              lastBarTime: bar.time,
              error: undefined,
            });
          } catch {
            publish({ phase: "error", error: "invalid-update" });
            disconnect();
          }
        },
      );
      if (typeof stop !== "function")
        throw new TypeError(
          "Feed subscribe must return an unsubscribe function.",
        );
      if (active) unsubscribe = stop;
      else stopSubscription(stop);
    }
    if (active) publish({ phase: feed.subscribe ? "streaming" : "ready" });
    return disconnect;
  } catch (error) {
    if (!active) return disconnect;
    publish({
      phase: "error",
      error: timedOut ? "history-timeout" : "history-or-subscription-failed",
    });
    disconnect();
    throw error;
  }
}
export function disconnectFeed(chart: FinancialChart): void {
  connections.get(chart)?.();
}
/** Links UTC time ranges/crosshairs; removal of a chart cannot break the remaining group. */
export function linkCharts(charts: readonly FinancialChart[]): () => void {
  const members = new Set(charts),
    off: (() => void)[] = [];
  let busy = false,
    closed = false;
  for (const chart of members) {
    off.push(chart.on("destroy", () => members.delete(chart)));
    off.push(
      chart.on("range", (range) => {
        if (busy || !range || closed) return;
        busy = true;
        try {
          for (const other of members)
            if (other !== chart)
              try {
                other.setVisibleRange(range);
              } catch {
                /* A disposed peer cannot stop synchronization. */
              }
        } finally {
          busy = false;
        }
      }),
    );
    off.push(
      chart.on("crosshair", (event) => {
        if (busy || closed) return;
        busy = true;
        try {
          for (const other of members)
            if (other !== chart)
              try {
                other.setCrosshair(event.time);
              } catch {}
        } finally {
          busy = false;
        }
      }),
    );
  }
  return () => {
    if (closed) return;
    closed = true;
    for (const fn of off) fn();
    members.clear();
  };
}
