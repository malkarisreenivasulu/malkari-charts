export interface Trade {
  time: number;
  price: number;
  size: number;
  side: "buy" | "sell" | "unknown";
}
export interface VolumeLevel {
  low: number;
  high: number;
  volume: number;
  buy: number;
  sell: number;
  unknown: number;
  delta: number;
}
export interface VolumeProfile {
  levels: VolumeLevel[];
  totalVolume: number;
  classifiedVolume: number;
  poc: number | null;
  valueAreaLow: number | null;
  valueAreaHigh: number | null;
  valueAreaFraction: number;
}
export interface FootprintBar {
  time: number;
  buy: number;
  sell: number;
  unknown: number;
  delta: number;
  cumulativeDelta: number;
  levels: VolumeLevel[];
}
export interface FlowOptions {
  binSize: number;
  barSeconds: number;
  valueArea?: number;
  anchorSeconds?: number;
}
export interface FlowSnapshot {
  profile: VolumeProfile;
  bars: FootprintBar[];
  tradeCount: number;
  from: number | null;
  to: number | null;
}
export function validateTrades(input: readonly Trade[]): Trade[] {
  if (!Array.isArray(input) || input.length > 100000)
    throw new RangeError("At most 100,000 ordered trades.");
  let total = 0;
  return input.map((t, i) => {
    if (
      !t ||
      !Number.isFinite(t.time) ||
      t.time < 0 ||
      t.time > 8.64e12 ||
      !Number.isFinite(t.price) ||
      t.price <= 0 ||
      !Number.isFinite(t.size) ||
      t.size <= 0 ||
      !["buy", "sell", "unknown"].includes(t.side) ||
      (i && t.time < input[i - 1].time)
    )
      throw new TypeError(
        "Trades require ascending UTC seconds, positive price/size and an explicit aggressor side.",
      );
    total += t.size;
    if (!Number.isFinite(total)) throw new RangeError("Trade volume overflow.");
    return { time: t.time, price: t.price, size: t.size, side: t.side };
  });
}
export function validateFlowOptions(o: FlowOptions): FlowOptions {
  if (
    !o ||
    !Number.isFinite(o.binSize) ||
    o.binSize <= 0 ||
    !Number.isInteger(o.barSeconds) ||
    o.barSeconds < 1 ||
    o.barSeconds > 604800 ||
    !Number.isSafeInteger(o.anchorSeconds ?? 0) ||
    Math.abs(o.anchorSeconds ?? 0) > 86400 ||
    !Number.isFinite(o.valueArea ?? 0.7) ||
    (o.valueArea ?? 0.7) <= 0 ||
    (o.valueArea ?? 0.7) > 1
  )
    throw new RangeError(
      "Invalid price-bin size, bar interval or value-area fraction.",
    );
  return {
    binSize: o.binSize,
    barSeconds: o.barSeconds,
    valueArea: o.valueArea ?? 0.7,
    ...(o.anchorSeconds === undefined
      ? {}
      : { anchorSeconds: o.anchorSeconds }),
  };
}
function levelsFor(trades: readonly Trade[], binSize: number): VolumeLevel[] {
  const map = new Map<number, VolumeLevel>();
  for (const t of trades) {
    const index = Math.floor(t.price / binSize + 1e-9);
    if (!Number.isSafeInteger(index))
      throw new RangeError("Price bins exceed numeric precision.");
    let level = map.get(index);
    if (!level) {
      if (map.size >= 2000)
        throw new RangeError(
          "At most 2,000 occupied price bins; increase bin size.",
        );
      level = {
        low: index * binSize,
        high: (index + 1) * binSize,
        volume: 0,
        buy: 0,
        sell: 0,
        unknown: 0,
        delta: 0,
      };
      map.set(index, level);
    }
    level.volume += t.size;
    level[t.side] += t.size;
    level.delta = level.buy - level.sell;
    if (!Number.isFinite(level.volume))
      throw new RangeError("Trade volume overflow.");
  }
  return [...map.values()].sort((a, b) => a.low - b.low);
}
/** Trade-based volume at price. This never distributes a candle's volume across its range. */
export function volumeProfile(
  trades: readonly Trade[],
  binSize: number,
  valueArea = 0.7,
): VolumeProfile {
  if (
    !Number.isFinite(binSize) ||
    binSize <= 0 ||
    !Number.isFinite(valueArea) ||
    valueArea <= 0 ||
    valueArea > 1
  )
    throw new RangeError("Invalid profile settings.");
  return profileFor(validateTrades(trades), binSize, valueArea);
}
function profileFor(
  valid: readonly Trade[],
  binSize: number,
  valueArea: number,
): VolumeProfile {
  const levels = levelsFor(valid, binSize),
    totalVolume = levels.reduce((s, l) => s + l.volume, 0),
    classifiedVolume = levels.reduce((s, l) => s + l.buy + l.sell, 0);
  if (!Number.isFinite(totalVolume))
    throw new RangeError("Profile volume overflow.");
  if (!levels.length)
    return {
      levels,
      totalVolume: 0,
      classifiedVolume: 0,
      poc: null,
      valueAreaLow: null,
      valueAreaHigh: null,
      valueAreaFraction: valueArea,
    };
  let peak = 0;
  levels.forEach((l, i) => {
    if (l.volume > levels[peak].volume) peak = i;
  });
  let lo = peak,
    hi = peak,
    acc = levels[peak].volume;
  while (acc < totalVolume * valueArea && (lo > 0 || hi < levels.length - 1)) {
    const lower = lo > 0 ? levels[lo - 1].volume : -1,
      upper = hi < levels.length - 1 ? levels[hi + 1].volume : -1;
    if (upper >= lower) acc += levels[++hi].volume;
    else acc += levels[--lo].volume;
  }
  return {
    levels,
    totalVolume,
    classifiedVolume,
    poc: (levels[peak].low + levels[peak].high) / 2,
    valueAreaLow: levels[lo].low,
    valueAreaHigh: levels[hi].high,
    valueAreaFraction: valueArea,
  };
}
export function analyzeFlow(
  trades: readonly Trade[],
  input: FlowOptions,
): FlowSnapshot {
  const o = validateFlowOptions(input),
    valid = validateTrades(trades),
    profile = profileFor(valid, o.binSize, o.valueArea!),
    groups = new Map<number, Trade[]>();
  for (const t of valid) {
    const time =
      Math.floor((t.time - (o.anchorSeconds ?? 0)) / o.barSeconds) *
        o.barSeconds +
      (o.anchorSeconds ?? 0);
    let list = groups.get(time);
    if (!list) groups.set(time, (list = []));
    list.push(t);
  }
  let cumulative = 0;
  const bars: FootprintBar[] = [...groups].map(([time, group]) => {
    const levels = levelsFor(group, o.binSize),
      buy = levels.reduce((s, l) => s + l.buy, 0),
      sell = levels.reduce((s, l) => s + l.sell, 0),
      unknown = levels.reduce((s, l) => s + l.unknown, 0),
      delta = buy - sell;
    cumulative += delta;
    return {
      time,
      buy,
      sell,
      unknown,
      delta,
      cumulativeDelta: cumulative,
      levels,
    };
  });
  return {
    profile,
    bars,
    tradeCount: valid.length,
    from: valid[0]?.time ?? null,
    to: valid.at(-1)?.time ?? null,
  };
}
