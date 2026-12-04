import type { Candle } from "./types.js";
/** Exact range extrema with amortized growth and O(log n) tail updates/queries. */
export class RangeIndex {
  private capacity = 1;
  private lows = new Float64Array(2);
  private highs = new Float64Array(2);
  private length = 0;
  constructor() {
    this.lows.fill(Infinity);
    this.highs.fill(-Infinity);
  }
  reset(length: number, read: (i: number) => number | null) {
    this.capacity = 1;
    while (this.capacity < length) this.capacity *= 2;
    this.length = length;
    this.lows = new Float64Array(this.capacity * 2);
    this.highs = new Float64Array(this.capacity * 2);
    this.lows.fill(Infinity);
    this.highs.fill(-Infinity);
    for (let i = 0; i < length; i++) {
      const v = read(i);
      if (v !== null && Number.isFinite(v))
        this.lows[this.capacity + i] = this.highs[this.capacity + i] = v;
    }
    for (let i = this.capacity - 1; i; i--) {
      this.lows[i] = Math.min(this.lows[i * 2], this.lows[i * 2 + 1]);
      this.highs[i] = Math.max(this.highs[i * 2], this.highs[i * 2 + 1]);
    }
  }
  get size() {
    return this.length;
  }
  get room() {
    return this.capacity;
  }
  update(index: number, value: number | null) {
    if (index < 0 || index >= this.capacity || !Number.isInteger(index))
      throw new RangeError("Range index capacity exceeded.");
    this.length = Math.max(this.length, index + 1);
    let i = index + this.capacity;
    this.lows[i] = value === null ? Infinity : value;
    this.highs[i] = value === null ? -Infinity : value;
    while ((i >>= 1) > 0) {
      this.lows[i] = Math.min(this.lows[i * 2], this.lows[i * 2 + 1]);
      this.highs[i] = Math.max(this.highs[i * 2], this.highs[i * 2 + 1]);
    }
  }
  query(from: number, to: number): [number, number] | null {
    let lo = Infinity,
      hi = -Infinity,
      a = Math.max(0, Math.floor(from)) + this.capacity,
      b = Math.min(this.length, Math.ceil(to)) + this.capacity;
    while (a < b) {
      if (a & 1) {
        lo = Math.min(lo, this.lows[a]);
        hi = Math.max(hi, this.highs[a++]);
      }
      if (b & 1) {
        --b;
        lo = Math.min(lo, this.lows[b]);
        hi = Math.max(hi, this.highs[b]);
      }
      a >>= 1;
      b >>= 1;
    }
    return lo === Infinity ? null : [lo, hi];
  }
}
export class CandleRanges {
  low = new RangeIndex();
  high = new RangeIndex();
  volume = new RangeIndex();
  private first: Candle | undefined;
  private last: Candle | undefined;
  private length = 0;
  sync(bars: readonly Candle[]) {
    if (
      this.first === bars[0] &&
      this.last === bars.at(-1) &&
      this.length === bars.length
    )
      return;
    if (
      this.first !== bars[0] ||
      bars.length < this.length ||
      bars.length > this.low.room
    ) {
      this.low.reset(bars.length, (i) => bars[i].low);
      this.high.reset(bars.length, (i) => bars[i].high);
      this.volume.reset(bars.length, (i) => bars[i].volume ?? null);
    } else {
      for (let i = Math.max(0, this.length - 1); i < bars.length; i++) {
        this.low.update(i, bars[i].low);
        this.high.update(i, bars[i].high);
        this.volume.update(i, bars[i].volume ?? null);
      }
    }
    this.first = bars[0];
    this.last = bars.at(-1);
    this.length = bars.length;
  }
}
export class PlotRanges {
  private entries = new WeakMap<
    (number | null)[],
    { index: RangeIndex; length: number }
  >();
  get(values: (number | null)[]): RangeIndex {
    let e = this.entries.get(values);
    if (!e) {
      e = { index: new RangeIndex(), length: 0 };
      e.index.reset(values.length, (i) => values[i]);
      this.entries.set(values, e);
    } else if (e.length !== values.length || values.length) {
      if (values.length < e.length || values.length > e.index.room)
        e.index.reset(values.length, (i) => values[i]);
      else
        for (let i = Math.max(0, e.length - 1); i < values.length; i++)
          e.index.update(i, values[i]);
    }
    e.length = values.length;
    return e.index;
  }
}
