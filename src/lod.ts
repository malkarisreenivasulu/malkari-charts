import type { Candle } from "./types.js";
/** Visual OHLC envelopes only; inspection and CSV always use original source bars. */
export function candleBuckets(
  bars: readonly Candle[],
  from: number,
  to: number,
  columns: number,
): { index: number; bar: Candle }[] {
  const stride = Math.max(1, Math.ceil((to - from) / Math.max(1, columns))),
    result: { index: number; bar: Candle }[] = [];
  for (let i = from; i < to; i += stride) {
    const end = Math.min(to, i + stride);
    if (stride === 1) {
      result.push({ index: i, bar: bars[i] });
      continue;
    }
    let high = -Infinity,
      low = Infinity,
      volume: number | undefined;
    for (let j = i; j < end; j++) {
      high = Math.max(high, bars[j].high);
      low = Math.min(low, bars[j].low);
      if (bars[j].volume !== undefined)
        volume = Math.max(volume ?? 0, bars[j].volume!);
    }
    result.push({
      index: (i + end - 1) / 2,
      bar: {
        time: bars[i].time,
        open: bars[i].open,
        close: bars[end - 1].close,
        high,
        low,
        volume,
      },
    });
  }
  return result;
}
/** Keep extrema in source order and explicit gap boundaries at dense zoom levels. */
export function plotIndices(
  values: readonly (number | null)[],
  from: number,
  to: number,
  columns: number,
): number[] {
  const stride = Math.max(1, Math.ceil((to - from) / Math.max(1, columns)));
  if (stride === 1)
    return Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
  const output: number[] = [];
  for (let i = from; i < to; i += stride) {
    const end = Math.min(to, i + stride),
      indices = new Set([i, end - 1]);
    let min = -1,
      max = -1,
      firstGap = -1,
      lastGap = -1;
    for (let j = i; j < end; j++) {
      const v = values[j];
      if (v === null || v === undefined) {
        if (firstGap < 0) firstGap = j;
        lastGap = j;
        continue;
      }
      if (min < 0 || v < values[min]!) min = j;
      if (max < 0 || v > values[max]!) max = j;
    }
    for (const j of [min, max, firstGap, lastGap]) if (j >= 0) indices.add(j);
    output.push(...[...indices].sort((a, b) => a - b));
  }
  return output;
}
