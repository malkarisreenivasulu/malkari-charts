import type { DataFeed, FeedRequest } from "./types.js";
import type { FinancialChart } from "./chart.js";
const connections = new WeakMap<FinancialChart, () => void>();
/** Disconnects the previous feed immediately. Late responses cannot overwrite a newer symbol. */
export async function connectFeed(
  chart: FinancialChart,
  feed: DataFeed,
  request: Omit<FeedRequest, "signal">,
): Promise<() => void> {
  connections.get(chart)?.();
  const controller = new AbortController();
  let active = true,
    removeDestroy: (() => void) | undefined,
    unsubscribe: (() => void) | undefined;
  const disconnect = () => {
    if (!active) return;
    active = false;
    controller.abort();
    removeDestroy?.();
    unsubscribe?.();
    if (connections.get(chart) === disconnect) connections.delete(chart);
  };
  connections.set(chart, disconnect);
  try {
    removeDestroy = chart.on("destroy", disconnect);
    chart.setOptions({ instrument: request.symbol });
    chart.setData([]);
    chart.clearTradeData();
    const bars = await feed.history({ ...request, signal: controller.signal });
    if (!active) return disconnect;
    chart.setData(bars);
    if (feed.subscribe) {
      const stop = feed.subscribe(
        { ...request, signal: controller.signal },
        (bar, opts) => {
          if (active) chart.update(bar, opts);
        },
      );
      if (active) unsubscribe = stop;
      else stop();
    }
    return disconnect;
  } catch (error) {
    disconnect();
    throw error;
  }
}
export function disconnectFeed(chart: FinancialChart): void {
  connections.get(chart)?.();
}
/** Links UTC time ranges and crosshairs. Keep instruments on compatible timeframes. */
export function linkCharts(charts: readonly FinancialChart[]): () => void {
  let busy = false;
  const off: (() => void)[] = [];
  for (const chart of charts) {
    off.push(
      chart.on("range", (range) => {
        if (busy || !range) return;
        busy = true;
        try {
          for (const other of charts)
            if (other !== chart) other.setVisibleRange(range);
        } finally {
          busy = false;
        }
      }),
    );
    off.push(
      chart.on("crosshair", (event) => {
        if (busy) return;
        busy = true;
        try {
          for (const other of charts)
            if (other !== chart) other.setCrosshair(event.time);
        } finally {
          busy = false;
        }
      }),
    );
  }
  return () => off.forEach((fn) => fn());
}
