/** UTC epoch seconds. Prices are in the host's declared units; volume is per bar. */
export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}
export interface Point {
  time: number;
  value: number;
}
export type ChartType =
  | "candlestick"
  | "hollow"
  | "ohlc"
  | "line"
  | "area"
  | "heikin-ashi"
  | "renko"
  | "footprint";
export type StudyType =
  | "sma"
  | "ema"
  | "wma"
  | "hma"
  | "bollinger"
  | "vwap"
  | "supertrend"
  | "rsi"
  | "macd"
  | "adx"
  | "atr"
  | "stochastic"
  | "obv"
  | "cci"
  | "roc"
  | "donchian"
  | "rma"
  | "dema"
  | "tema"
  | "trima"
  | "vwma"
  | "keltner"
  | "envelopes"
  | "ichimoku"
  | "psar"
  | "williamsr"
  | "mfi"
  | "cmf"
  | "aroon"
  | "awesome"
  | "momentum"
  | "stddev"
  | "bbwidth"
  | "zscore"
  | "stochrsi"
  | "coppock"
  | "ultimate"
  | "trix"
  | "dpo"
  | "choppiness";
export interface Study {
  id?: string;
  type: StudyType;
  period?: number;
  fast?: number;
  slow?: number;
  signal?: number;
  multiplier?: number;
  color?: string;
  visible?: boolean;
}
export interface Plot {
  name: string;
  values: (number | null)[];
  color: string;
  histogram?: boolean;
}
export interface StudyResult {
  id: string;
  type: StudyType;
  pane: "price" | "separate";
  plots: Plot[];
  levels?: number[];
  bounds?: [number, number];
}
export interface Anchor {
  time: number;
  price: number;
}
export type DrawingType =
  | "horizontal"
  | "vertical"
  | "trend"
  | "ray"
  | "extended"
  | "arrow"
  | "rectangle"
  | "ellipse"
  | "fibonacci"
  | "measure"
  | "text";
export interface Drawing {
  id: string;
  type: DrawingType;
  points: Anchor[];
  color?: string;
  label?: string;
  locked?: boolean;
  visible?: boolean;
  lineWidth?: number;
  dash?: "solid" | "dashed" | "dotted";
}
export interface PriceAlert {
  id: string;
  price: number;
  direction: "above" | "below";
  enabled?: boolean;
}
export interface Theme {
  background: string;
  grid: string;
  text: string;
  muted: string;
  up: string;
  down: string;
  accent: string;
  crosshair: string;
  border: string;
}
export interface ChartOptions {
  theme?: "dark" | "light";
  colors?: Partial<Theme>;
  type?: ChartType;
  timezone?: string;
  precision?: number;
  instrument?: string;
  maxBars?: number;
  showVolume?: boolean;
  scale?: "linear" | "log";
  renkoSize?: number;
  fontSize?: number;
  barSpacing?: number;
  pixelRatio?: number;
  priceOnlyAutoScale?: boolean;
  onError?: (message: string) => void;
}
export interface VisibleRange {
  from: number;
  to: number;
}
export interface Layout {
  version: 1;
  options: Omit<ChartOptions, "onError">;
  studies: Study[];
  drawings: Drawing[];
  alerts: PriceAlert[];
}
export interface ChartEvents {
  selection: Drawing | null;
  destroy: undefined;
  crosshair: { time: number | null; candle: Candle | null };
  range: VisibleRange | null;
  data: { count: number; change: "set" | "append" | "replace" | "prepend" };
  drawing: Drawing[];
  alert: { alert: PriceAlert; candle: Candle };
  error: { message: string };
  replay: { active: boolean; revealed: number; total: number };
}
export interface FeedRequest {
  symbol: string;
  interval: string;
  signal?: AbortSignal;
}
/** A feed supplies closed history and full bar replacements, never secrets in chart state. */
export interface DataFeed {
  history(request: FeedRequest): Promise<Candle[]>;
  subscribe?(
    request: FeedRequest,
    update: (bar: Candle, options?: { confirmed?: boolean }) => void,
  ): () => void;
}

/** Connection diagnostics contain no adapter requests, credentials or raw provider errors. */
export interface FeedState {
  phase: "loading" | "ready" | "streaming" | "error" | "disconnected";
  symbol: string;
  interval: string;
  historyBars: number;
  updates: number;
  lastBarTime: number | null;
  error?:
    | "history-timeout"
    | "history-or-subscription-failed"
    | "invalid-update"
    | "unsubscribe-failed";
}
export interface FeedConnectionOptions {
  /** 30s by default, 0 disables; cancellation does not rely on provider cooperation. */
  historyTimeoutMs?: number;
  onState?: (state: FeedState) => void;
}
export interface HistoryMerge {
  added: number;
  updated: number;
  evicted: number;
}
export interface ChartMarker {
  id: string;
  time: number;
  position: "above" | "below";
  text: string;
  color?: string;
}
