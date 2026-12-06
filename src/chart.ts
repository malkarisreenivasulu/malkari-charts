import { CandleRanges, PlotRanges } from "./ranges.js";
import {
  analyzeFlow,
  validateTrades,
  validateFlowOptions,
  type Trade,
  type FlowOptions,
  type FlowSnapshot,
} from "./flow.js";
import { TrendLensCache } from "./analysis.js";
import {
  drawingTools,
  drawingAnchorCount,
  DrawingHistory,
  distanceToSegment,
} from "./drawings.js";
import { candleBuckets, plotIndices } from "./lod.js";
import type {
  Candle,
  Point,
  ChartOptions,
  Theme,
  Study,
  StudyResult,
  Drawing,
  DrawingType,
  PriceAlert,
  ChartEvents,
  VisibleRange,
  Layout,
} from "./types.js";
import {
  validateBar,
  validateBars,
  validatePoints,
  validateStudy,
  validateDrawing,
  validateAlert,
  validateLayout,
  chartTypes,
  heikinAshi,
  renko,
  toCSV,
} from "./data.js";
import { validateMarkers } from "./history.js";
import { StudyCache } from "./streaming.js";
const themes: Record<"dark" | "light", Theme> = {
  dark: {
    background: "#10151f",
    grid: "#202837",
    text: "#e0e7f1",
    muted: "#8392aa",
    up: "#4fd1ac",
    down: "#f27c91",
    accent: "#7ca9ff",
    crosshair: "#8d9eb9",
    border: "#2a3447",
  },
  light: {
    background: "#ffffff",
    grid: "#edf0f5",
    text: "#202b41",
    muted: "#768197",
    up: "#07876b",
    down: "#d64762",
    accent: "#326ed0",
    crosshair: "#768197",
    border: "#dce2ec",
  },
};
type Pane = {
  top: number;
  bottom: number;
  min: number;
  max: number;
  kind: "price" | "volume" | "study";
  study?: StudyResult;
  log?: boolean;
};
function options(input: ChartOptions): ChartOptions {
  const allowed: ChartOptions = {};
  for (const key of [
    "theme",
    "type",
    "timezone",
    "precision",
    "instrument",
    "maxBars",
    "showVolume",
    "scale",
    "renkoSize",
    "fontSize",
    "barSpacing",
    "pixelRatio",
    "priceOnlyAutoScale",
    "onError",
  ] as const)
    if (input[key] !== undefined) (allowed as any)[key] = input[key];
  if (input.colors) {
    allowed.colors = {};
    for (const key of Object.keys(themes.dark) as (keyof Theme)[])
      if (input.colors[key] !== undefined) {
        if (typeof input.colors[key] !== "string")
          throw new TypeError("Invalid theme color.");
        allowed.colors[key] = input.colors[key];
      }
  }
  const o: ChartOptions = {
    theme: "dark",
    type: "candlestick",
    timezone: "UTC",
    precision: 2,
    maxBars: 20000,
    showVolume: true,
    scale: "linear",
    fontSize: 12,
    barSpacing: 8,
    priceOnlyAutoScale: false,
    ...allowed,
  };
  if (
    !["dark", "light"].includes(o.theme!) ||
    !chartTypes.includes(o.type!) ||
    !["linear", "log"].includes(o.scale!)
  )
    throw new TypeError("Invalid chart theme, type, or scale.");
  if (
    !Number.isInteger(o.precision) ||
    o.precision! < 0 ||
    o.precision! > 8 ||
    !Number.isInteger(o.maxBars) ||
    o.maxBars! < 2 ||
    o.maxBars! > 100000 ||
    !Number.isFinite(o.fontSize) ||
    o.fontSize! < 8 ||
    o.fontSize! > 24
  )
    throw new RangeError(
      "Invalid precision, maxBars (2–100000), or fontSize (8–24).",
    );
  if (
    o.renkoSize !== undefined &&
    (!Number.isFinite(o.renkoSize) || o.renkoSize <= 0)
  )
    throw new RangeError("Renko box size must be positive.");
  if (
    o.instrument !== undefined &&
    (typeof o.instrument !== "string" || o.instrument.length > 120)
  )
    throw new TypeError("Invalid instrument label.");
  if (o.onError !== undefined && typeof o.onError !== "function")
    throw new TypeError("onError must be a function.");
  if (typeof o.showVolume !== "boolean" || typeof o.timezone !== "string")
    throw new TypeError("Invalid volume visibility or timezone.");
  if (
    !Number.isFinite(o.barSpacing) ||
    o.barSpacing! < 2 ||
    o.barSpacing! > 40 ||
    (o.pixelRatio !== undefined &&
      (!Number.isFinite(o.pixelRatio) ||
        o.pixelRatio < 0.5 ||
        o.pixelRatio > 3)) ||
    typeof o.priceOnlyAutoScale !== "boolean"
  )
    throw new RangeError("Invalid density, pixel ratio or autoscale setting.");
  new Intl.DateTimeFormat("en-GB", { timeZone: o.timezone });
  return o;
}
/** Original Canvas renderer. No market connection or order execution is built in. */
export class FinancialChart {
  private host: HTMLElement;
  private canvas: HTMLCanvasElement;
  private overlay: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private ink: CanvasRenderingContext2D;
  private opts: ChartOptions;
  private source: Candle[] = [];
  private trades: Trade[] = [];
  private flowOptions: FlowOptions | null = null;
  private flowRevision = 0;
  private flowCache: { key: string; value: FlowSnapshot } | null = null;
  private profileVisible = false;
  private studies: Study[] = [];
  private drawings: Drawing[] = [];
  private alerts: PriceAlert[] = [];
  private markers: import("./types.js").ChartMarker[] = [];
  private comparisons = new Map<string, { points: Point[]; color: string }>();
  private listeners = new Map<string, Set<(event: any) => void>>();
  private observer: ResizeObserver;
  private cleanup: (() => void)[] = [];
  private frame = 0;
  private dead = false;
  private width = 1;
  private height = 1;
  private panes: Pane[] = [];
  private view: Candle[] = [];
  private closeValues: number[] = [];
  private closeFirst: Candle | undefined;
  private closeLast: Candle | undefined;
  private candleRanges = new CandleRanges();
  private plotRanges = new PlotRanges();
  private plotBounds = new Map<
    StudyResult["plots"][number],
    import("./ranges.js").RangeIndex
  >();
  private autoDensity = true;
  private results: StudyResult[] = [];
  private studyCache = new StudyCache();
  private lensCache = new TrendLensCache();
  private performanceStats = {
    lastRenderMs: 0,
    frames: 0,
    visibleBars: 0,
    retainedBars: 0,
  };
  private dirty = true;
  private start = 0;
  private count = 140;
  private hover: number | null = null;
  private hoverY: number | null = null;
  private drag: { x: number; start: number } | null = null;
  private tool: DrawingType | "pan" = "pan";
  private drawingHistory = new DrawingHistory();
  private selected: string | null = null;
  private magnet = false;
  private drawingStyle: Partial<Drawing> = {};
  private drawDrag: {
    id: string;
    point: number | null;
    at: { x: number; y: number };
    before: Drawing[];
    original: Drawing;
  } | null = null;
  private anchor: { time: number; price: number } | null = null;
  private replay: number | null = null;
  private confirmedTime: number | null = null;
  private confirmedClose: number | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch: { distance: number; count: number; index: number } | null =
    null;
  constructor(container: HTMLElement | string, input: ChartOptions = {}) {
    const host =
      typeof container === "string"
        ? document.querySelector<HTMLElement>(container)
        : container;
    if (!host) throw new TypeError("Chart container not found.");
    this.opts = options(input);
    this.host = host;
    this.canvas = document.createElement("canvas");
    this.overlay = document.createElement("canvas");
    const ctx = this.canvas.getContext("2d"),
      ink = this.overlay.getContext("2d");
    if (!ctx || !ink) throw new Error("Canvas 2D is unavailable.");
    this.ctx = ctx;
    this.ink = ink;
    const shell = document.createElement("div");
    shell.style.cssText =
      "position:relative;width:100%;height:100%;min-height:160px;overflow:hidden;";
    shell.setAttribute("data-malkari-chart", "");
    for (const c of [this.canvas, this.overlay]) {
      c.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
      shell.append(c);
    }
    this.overlay.style.touchAction = "none";
    this.overlay.tabIndex = 0;
    this.overlay.setAttribute("role", "img");
    this.overlay.setAttribute(
      "aria-label",
      "Financial chart. Arrow keys pan, plus and minus zoom, Escape cancels drawing.",
    );
    host.append(shell);
    this.cleanup.push(() => shell.remove());
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(shell);
    this.bind();
    this.resize();
  }
  private alive() {
    if (this.dead) throw new Error("Chart has been destroyed.");
  }
  private emit<K extends keyof ChartEvents>(key: K, value: ChartEvents[K]) {
    for (const fn of this.listeners.get(key) ?? [])
      try {
        fn(value);
      } catch {
        /* A host listener must not break rendering or feed delivery. */
      }
  }
  on<K extends keyof ChartEvents>(
    key: K,
    fn: (event: ChartEvents[K]) => void,
  ): () => void {
    this.alive();
    let set = this.listeners.get(key);
    if (!set) this.listeners.set(key, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }
  private fail(error: unknown) {
    const message =
      error instanceof Error ? error.message : "Chart operation failed.";
    this.emit("error", { message });
    try {
      this.opts.onError?.(message);
    } catch {}
  }
  private resize() {
    if (this.dead) return;
    const rect = this.canvas.parentElement!.getBoundingClientRect();
    this.width = Math.max(1, rect.width);
    this.height = Math.max(160, rect.height);
    const ratio =
      this.opts.pixelRatio ?? Math.min(2, window.devicePixelRatio || 1);
    if (this.autoDensity) {
      this.count = this.defaultCount(this.view.length || this.source.length);
      this.start = Math.max(
        0,
        (this.view.length || this.source.length) - this.count,
      );
    }
    for (const c of [this.canvas, this.overlay]) {
      c.width = Math.round(this.width * ratio);
      c.height = Math.round(this.height * ratio);
      c.getContext("2d")!.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    this.schedule();
  }
  private schedule() {
    if (!this.dead && !this.frame)
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        try {
          this.render();
        } catch (e) {
          this.ctx.fillStyle = this.theme.background;
          this.ctx.fillRect(0, 0, this.width, this.height);
          this.ctx.fillStyle = this.theme.text;
          this.ctx.fillText(
            "Unable to render this view. Change the chart settings.",
            16,
            30,
          );
          this.fail(e);
        }
      });
  }
  private get theme(): Theme {
    return { ...themes[this.opts.theme!], ...this.opts.colors };
  }
  private data(): Candle[] {
    return this.replay === null
      ? this.source
      : this.source.slice(0, this.replay);
  }
  setData(input: readonly Candle[]): void {
    this.alive();
    const bars = validateBars(input).slice(-this.opts.maxBars!);
    const wasReplaying = this.replay !== null;
    this.source = bars;
    this.replay = null;
    this.confirmedTime = bars.at(-1)?.time ?? null;
    this.confirmedClose = bars.at(-1)?.close ?? null;
    this.autoDensity = true;
    this.count = this.defaultCount(bars.length);
    this.start = Math.max(0, bars.length - this.count);
    this.changed("set");
    if (wasReplaying) this.emitReplay();
  }
  update(
    input: Candle,
    { confirmed = false }: { confirmed?: boolean } = {},
  ): void {
    this.alive();
    if (this.replay !== null)
      throw new Error("Stop replay before streaming updates.");
    const b = validateBar(input),
      last = this.source.at(-1);
    if (last && b.time < last.time)
      throw new RangeError(
        "Updates may only replace the last bar or append a newer bar.",
      );
    const replace = last?.time === b.time,
      following = this.start + this.count >= this.view.length - 1;
    if (replace) this.source[this.source.length - 1] = b;
    else this.source.push(b);
    if (this.source.length > this.opts.maxBars!) {
      this.source.shift();
      if (!following) this.start = Math.max(0, this.start - 1);
    }
    if (following) this.start = Math.max(0, this.source.length - this.count);
    if (
      confirmed &&
      (this.confirmedTime === null || b.time > this.confirmedTime)
    ) {
      const previous = this.confirmedClose;
      this.confirmedTime = b.time;
      this.confirmedClose = b.close;
      if (previous !== null)
        for (const alert of this.alerts)
          if (
            alert.enabled &&
            (alert.direction === "above"
              ? previous < alert.price && b.close >= alert.price
              : previous > alert.price && b.close <= alert.price)
          )
            this.emit("alert", { alert: { ...alert }, candle: { ...b } });
    }
    this.changed(replace ? "replace" : "append");
  }
  private changed(change: "set" | "replace" | "append" | "prepend") {
    this.dirty = true;
    this.schedule();
    this.emit("data", { count: this.data().length, change });
  }
  /** Prepend older history without resetting the visible time window or replay cutoff. */
  prependData(input: readonly Candle[]): import("./types.js").HistoryMerge {
    this.alive();
    const incoming = validateBars(input);
    const first = this.source[0]?.time;
    const older =
      first === undefined ? incoming : incoming.filter((b) => b.time < first);
    if (!older.length) return { added: 0, updated: 0, evicted: 0 };
    if (first === undefined) {
      this.setData(older);
      return {
        added: this.source.length,
        updated: 0,
        evicted: Math.max(0, older.length - this.source.length),
      };
    }
    const room = Math.max(0, this.opts.maxBars! - this.source.length),
      accepted = room ? older.slice(-room) : [];
    const kept = room ? accepted : [];
    if (!kept.length) return { added: 0, updated: 0, evicted: older.length };
    this.source = [...kept, ...this.source];
    this.start += kept.length;
    if (this.replay !== null) this.replay += kept.length;
    this.changed("prepend");
    return {
      added: kept.length,
      updated: 0,
      evicted: older.length - kept.length,
    };
  }
  getData(): Candle[] {
    this.alive();
    return this.data().map((x) => ({ ...x }));
  }
  setOptions(input: Partial<ChartOptions>): void {
    this.alive();
    const next = options({ ...this.opts, ...input });
    const previousType = this.opts.type;
    const densityChanged = next.barSpacing !== this.opts.barSpacing,
      ratioChanged = next.pixelRatio !== this.opts.pixelRatio;
    this.opts = next;
    this.dirty = true;
    if (this.source.length > next.maxBars!) {
      const removed = this.source.length - next.maxBars!;
      const cut =
        this.replay === null
          ? removed
          : Math.max(0, this.replay - next.maxBars!);
      this.source = this.source.slice(cut, cut + next.maxBars!);
      if (this.replay !== null) this.replay -= cut;
      this.start = Math.max(0, this.start - cut);
    }
    if (next.type !== previousType) this.fitContent();
    if (densityChanged && this.autoDensity) this.resetView();
    if (ratioChanged) this.resize();
    this.dirty = true;
    this.schedule();
  }
  getOptions(): ChartOptions {
    return { ...this.opts, colors: { ...this.opts.colors } };
  }
  addStudy(input: Study): string {
    this.alive();
    if (this.studies.length >= 20) throw new RangeError("At most 20 studies.");
    const s = validateStudy({
      ...input,
      id: input.id ?? `${input.type}-${crypto.randomUUID()}`,
    });
    if (this.studies.some((x) => x.id === s.id))
      throw new Error("Duplicate study ID.");
    this.studies.push(s);
    this.dirty = true;
    this.schedule();
    return s.id!;
  }
  updateStudy(id: string, patch: Partial<Omit<Study, "id">>): void {
    this.alive();
    const index = this.studies.findIndex((s) => s.id === id);
    if (index < 0) throw new Error("Study not found.");
    const next = validateStudy({ ...this.studies[index], ...patch, id });
    this.studies[index] = next;
    this.dirty = true;
    this.schedule();
  }
  removeStudy(id: string): void {
    this.alive();
    this.studies = this.studies.filter((x) => x.id !== id);
    this.dirty = true;
    this.schedule();
  }
  getStudies(): Study[] {
    return this.studies.map((x) => ({ ...x }));
  }
  addDrawing(input: Drawing): void {
    this.alive();
    const d = validateDrawing(input);
    if (this.drawings.some((x) => x.id === d.id))
      throw new Error("Duplicate drawing ID.");
    if (this.drawings.length >= 200)
      throw new RangeError("At most 200 drawings.");
    this.drawingHistory.record(this.drawings);
    this.drawings.push(d);
    this.schedule();
    this.emit("drawing", this.getDrawings());
  }
  removeDrawing(id: string): void {
    this.alive();
    if (this.drawings.some((d) => d.id === id))
      this.drawingHistory.record(this.drawings);
    this.drawings = this.drawings.filter((d) => d.id !== id);
    if (this.selected === id) this.selectDrawing(null);
    this.schedule();
    this.emit("drawing", this.getDrawings());
  }
  clearDrawings({
    resetHistory = false,
  }: { resetHistory?: boolean } = {}): void {
    this.alive();
    if (this.drawings.length && !resetHistory)
      this.drawingHistory.record(this.drawings);
    if (resetHistory) this.drawingHistory.clear();
    this.drawings = [];
    this.selectDrawing(null);
    this.anchor = null;
    this.schedule();
    this.emit("drawing", []);
  }
  getDrawings(): Drawing[] {
    return this.drawings.map((d) => ({
      ...d,
      points: d.points.map((p) => ({ ...p })),
    }));
  }
  setDrawingTool(tool: DrawingType | "pan"): void {
    this.alive();
    if (tool !== "pan" && !drawingTools.includes(tool))
      throw new TypeError("Invalid drawing tool.");
    this.tool = tool;
    this.anchor = null;
    this.overlay.style.cursor = tool === "pan" ? "crosshair" : "copy";
  }
  updateDrawing(id: string, patch: Partial<Omit<Drawing, "id">>): void {
    this.alive();
    const index = this.drawings.findIndex((d) => d.id === id);
    if (index < 0) throw new Error("Drawing not found.");
    const updated = validateDrawing({ ...this.drawings[index], ...patch, id });
    this.drawingHistory.record(this.drawings);
    this.drawings[index] = updated;
    this.schedule();
    this.emit("drawing", this.getDrawings());
    if (this.selected === id) this.emit("selection", this.getSelectedDrawing());
  }
  selectDrawing(id: string | null): void {
    this.alive();
    if (id !== null && !this.drawings.some((d) => d.id === id))
      throw new Error("Drawing not found.");
    this.selected = id;
    this.schedule();
    this.emit("selection", this.getSelectedDrawing());
  }
  getSelectedDrawing(): Drawing | null {
    return this.getDrawings().find((d) => d.id === this.selected) ?? null;
  }
  undoDrawing(): void {
    this.alive();
    this.drawings = this.drawingHistory.undo(this.drawings);
    this.selectDrawing(null);
    this.schedule();
    this.emit("drawing", this.getDrawings());
  }
  redoDrawing(): void {
    this.alive();
    this.drawings = this.drawingHistory.redo(this.drawings);
    this.selectDrawing(null);
    this.schedule();
    this.emit("drawing", this.getDrawings());
  }
  getDrawingHistory() {
    return this.drawingHistory.status;
  }
  setMagnet(enabled: boolean): void {
    this.alive();
    this.magnet = enabled;
  }
  setDrawingStyle(
    style: Pick<Drawing, "color" | "lineWidth" | "dash" | "label">,
  ): void {
    this.alive();
    validateDrawing({
      id: "style",
      type: "horizontal",
      points: [{ time: 0, price: 1 }],
      ...style,
    });
    this.drawingStyle = {
      color: style.color,
      lineWidth: style.lineWidth,
      dash: style.dash,
      label: style.label,
    };
  }
  setMarkers(input: readonly import("./types.js").ChartMarker[]): void {
    this.alive();
    this.markers = validateMarkers(input);
    this.schedule();
  }
  getMarkers(): import("./types.js").ChartMarker[] {
    this.alive();
    return this.markers.map((m) => ({ ...m }));
  }
  addAlert(input: PriceAlert): void {
    this.alive();
    const a = validateAlert(input);
    if (this.alerts.length >= 100 || this.alerts.some((x) => x.id === a.id))
      throw new RangeError("Duplicate alert ID or alert limit reached.");
    this.alerts.push(a);
    this.schedule();
  }
  removeAlert(id: string): void {
    this.alive();
    this.alerts = this.alerts.filter((a) => a.id !== id);
    this.schedule();
  }
  getAlerts(): PriceAlert[] {
    return this.alerts.map((x) => ({ ...x }));
  }
  addComparison(id: string, points: readonly Point[], color = "#e5b96b"): void {
    this.alive();
    if (
      !id ||
      id.length > 80 ||
      (!this.comparisons.has(id) && this.comparisons.size >= 5)
    )
      throw new RangeError("Comparison ID or limit invalid.");
    this.comparisons.set(id, { points: validatePoints(points), color });
    this.dirty = true;
    this.schedule();
  }
  removeComparison(id: string): void {
    this.alive();
    this.comparisons.delete(id);
    this.dirty = true;
    this.schedule();
  }
  private prepare() {
    if (!this.dirty) return;
    const bars = this.data();
    this.view =
      this.opts.type === "heikin-ashi"
        ? heikinAshi(bars)
        : this.opts.type === "renko"
          ? renko(
              bars,
              this.opts.renkoSize ??
                Math.max(0.01, (bars.at(-1)?.close ?? 100) * 0.002),
            )
          : bars;
    if (
      this.closeFirst !== this.view[0] ||
      this.closeValues.length > this.view.length
    ) {
      this.closeValues = this.view.map((b) => b.close);
    } else if (
      this.closeLast !== this.view.at(-1) ||
      this.closeValues.length !== this.view.length
    ) {
      for (
        let i = Math.max(0, this.closeValues.length - 1);
        i < this.view.length;
        i++
      )
        this.closeValues[i] = this.view[i].close;
    }
    this.closeFirst = this.view[0];
    this.closeLast = this.view.at(-1);
    this.candleRanges.sync(this.view);
    // Studies always use real source candles. Renko has a distinct, nonuniform index so studies are hidden there.
    this.results =
      this.opts.type === "renko"
        ? []
        : this.studies
            .filter((s) => s.visible !== false)
            .map((s) => this.studyCache.sync(bars, s, this.opts.timezone));
    this.studyCache.prune(this.studies.map((s) => s.id!));
    if (this.opts.type !== "renko" && this.comparisons.size) {
      const plots: StudyResult["plots"] = [];
      for (const [id, c] of this.comparisons) {
        const map = new Map(c.points.map((p) => [p.time, p.value]));
        let base: number | null = null,
          primary: number | null = null;
        const values = bars.map((b) => {
          const v = map.get(b.time);
          if (v === undefined) return null;
          if (base === null) {
            base = v;
            primary = b.close;
          }
          return (v / base - 1) * 100;
        });
        plots.push({ name: id, values, color: c.color });
        if (plots.length === 1) {
          const first = values.findIndex((x) => x !== null);
          plots.unshift({
            name: this.opts.instrument ?? "Primary",
            values: bars.map((b, i) =>
              i < first || first < 0 ? null : (b.close / primary! - 1) * 100,
            ),
            color: this.theme.accent,
          });
        }
      }
      this.results.push({
        id: "comparison",
        type: "roc",
        pane: "separate",
        plots,
        levels: [0],
      });
    }
    this.plotBounds.clear();
    for (const result of this.results)
      for (const plot of result.plots)
        this.plotBounds.set(plot, this.plotRanges.get(plot.values));
    this.dirty = false;
  }
  fitContent(): void {
    this.alive();
    this.prepare();
    this.autoDensity = false;
    this.count = Math.max(12, this.view.length);
    this.start = 0;
    this.schedule();
    this.rangeChanged();
  }
  resetView(): void {
    this.alive();
    this.prepare();
    this.autoDensity = true;
    this.count = this.defaultCount(this.view.length);
    this.start = Math.max(0, this.view.length - this.count);
    this.schedule();
    this.rangeChanged();
  }
  getVisibleRange(): VisibleRange | null {
    this.prepare();
    const first = this.view[Math.floor(this.start)],
      last =
        this.view[
          Math.min(this.view.length - 1, Math.ceil(this.start + this.count) - 1)
        ];
    return first && last ? { from: first.time, to: last.time } : null;
  }
  setVisibleRange(range: VisibleRange): void {
    this.alive();
    if (
      !range ||
      !Number.isFinite(range.from) ||
      !Number.isFinite(range.to) ||
      range.from > range.to
    )
      throw new TypeError("Invalid visible range.");
    this.prepare();
    const from = this.view.findIndex((b) => b.time >= range.from),
      to = this.view.findIndex((b) => b.time > range.to);
    if (from < 0) return;
    this.autoDensity = false;
    this.start = from;
    this.count = Math.max(2, (to < 0 ? this.view.length : to) - from);
    this.schedule();
    this.rangeChanged();
  }
  private rangeChanged() {
    this.emit("range", this.getVisibleRange());
  }
  private clampView() {
    this.count = Math.max(
      this.opts.type === "footprint" ? 2 : 8,
      Math.min(Math.max(12, this.view.length), this.count),
    );
    this.start = Math.max(
      0,
      Math.min(Math.max(0, this.view.length - this.count), this.start),
    );
  }
  private defaultCount(length: number) {
    if (this.opts.type === "footprint")
      return Math.min(
        Math.max(2, length),
        Math.max(2, Math.floor(this.plotWidth / 110)),
      );
    return Math.min(
      Math.max(12, length),
      Math.max(12, Math.floor(this.plotWidth / this.opts.barSpacing!)),
    );
  }
  private zoom(factor: number, x = this.plotWidth / 2) {
    this.autoDensity = false;
    const index = this.start + (x / this.plotWidth) * this.count;
    this.count *= factor;
    this.clampView();
    this.start = index - (x / this.plotWidth) * this.count;
    this.clampView();
    this.schedule();
    this.rangeChanged();
  }
  private get plotWidth() {
    return Math.max(1, this.width - 76);
  }
  private x(index: number) {
    return ((index - this.start + 0.5) * this.plotWidth) / this.count;
  }
  private y(value: number, p: Pane) {
    const v = p.log ? Math.log(value) : value;
    return p.bottom - ((v - p.min) / (p.max - p.min)) * (p.bottom - p.top);
  }
  private priceAt(y: number, p: Pane) {
    const n = p.min + ((p.bottom - y) / (p.bottom - p.top)) * (p.max - p.min);
    return p.log ? Math.exp(n) : n;
  }
  private pane(
    top: number,
    bottom: number,
    values: number[],
    kind: Pane["kind"],
    study?: StudyResult,
  ): Pane {
    const log = kind === "price" && this.opts.scale === "log";
    const a = values
      .filter((v) => Number.isFinite(v) && (!log || v > 0))
      .map((v) => (log ? Math.log(v) : v));
    let min = 0,
      max = 1;
    if (a.length) {
      min = Infinity;
      max = -Infinity;
      for (const v of a) {
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
    }
    if (study?.bounds) {
      [min, max] = study.bounds;
    } else {
      const pad = Math.max((max - min) * 0.09, Math.abs(max) * 0.001, 1e-8);
      min -= pad;
      max += pad;
    }
    return { top, bottom, min, max, kind, study, log };
  }
  private text(
    text: string,
    x: number,
    y: number,
    color = this.theme.muted,
    align: CanvasTextAlign = "left",
  ) {
    this.ctx.fillStyle = color;
    this.ctx.textAlign = align;
    this.ctx.fillText(text, x, y);
    this.ctx.textAlign = "left";
  }
  private line(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    dash: number[] = [],
  ) {
    const c = this.ctx;
    c.strokeStyle = color;
    c.setLineDash(dash);
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
    c.setLineDash([]);
  }
  private render() {
    const started = performance.now();
    this.prepare();
    this.clampView();
    const c = this.ctx,
      t = this.theme,
      w = this.plotWidth,
      h = this.height - 27;
    c.fillStyle = t.background;
    c.fillRect(0, 0, this.width, this.height);
    c.font = `${this.opts.fontSize}px ui-monospace, SFMono-Regular, monospace`;
    c.lineWidth = 1;
    const from = Math.max(0, Math.floor(this.start)),
      to = Math.min(this.view.length, Math.ceil(this.start + this.count) + 1),
      visible = this.view.slice(from, to),
      buckets = candleBuckets(this.view, from, to, Math.ceil(w)),
      priceResults = this.results.filter((r) => r.pane === "price"),
      separate = this.results.filter((r) => r.pane === "separate");
    const volume = this.opts.showVolume && this.opts.type !== "renko",
      units = 5 + (volume ? 1 : 0) + separate.length * 1.5,
      unit = Math.max(1, h / units);
    let bottom = unit * 5;
    const values: number[] = [];
    const low = this.candleRanges.low.query(from, to),
      high = this.candleRanges.high.query(from, to);
    if (low) values.push(low[0]);
    if (high) values.push(high[1]);
    if (!this.opts.priceOnlyAutoScale)
      for (const s of priceResults)
        for (const plot of s.plots) {
          const bounds = this.plotBounds.get(plot)?.query(from, to);
          if (bounds) {
            if (this.opts.scale === "log" && bounds[0] <= 0) {
              for (let i = from; i < to; i++) {
                const v = plot.values[i];
                if (v !== null && v > 0) values.push(v);
              }
            } else values.push(...bounds);
          }
        }
    this.panes = [this.pane(20, bottom - 5, values, "price")];
    if (volume) {
      const bounds = this.candleRanges.volume.query(from, to),
        pane = this.pane(
          bottom + 15,
          bottom + unit - 4,
          bounds ? [0, bounds[1]] : [0, 1],
          "volume",
        );
      pane.min = 0;
      this.panes.push(pane);
      bottom += unit;
    }
    for (const study of separate) {
      const values = study.plots.flatMap(
        (plot) => this.plotBounds.get(plot)?.query(from, to) ?? [],
      );
      values.push(...(study.levels ?? []));
      this.panes.push(
        this.pane(bottom + 19, bottom + unit * 1.5 - 5, values, "study", study),
      );
      bottom += unit * 1.5;
    }
    for (const p of this.panes) {
      this.line(0, p.top - 12, this.width, p.top - 12, t.border);
      for (let j = 0; j <= 4; j++) {
        const value = p.min + ((p.max - p.min) * j) / 4,
          y = p.bottom - ((p.bottom - p.top) * j) / 4;
        this.line(0, y, w, y, t.grid);
        this.text(
          this.format(p.log ? Math.exp(value) : value, p.kind),
          w + 8,
          y + 4,
        );
      }
      for (let j = 0; j < 7; j++) {
        const x = (w * j) / 6;
        this.line(x, p.top, x, p.bottom, t.grid);
      }
      if (p.kind === "study") {
        this.text(
          p.study!.plots.map((x) => x.name).join(" · "),
          8,
          p.top - 4,
          t.muted,
        );
        for (const level of p.study!.levels ?? []) {
          const y = this.y(level, p);
          if (y >= p.top && y <= p.bottom)
            this.line(0, y, w, y, t.border, [4, 4]);
        }
      } else if (p.kind === "volume")
        this.text("VOLUME · per bar", 8, p.top - 4);
    }
    const p = this.panes[0];
    c.save();
    c.beginPath();
    c.rect(0, p.top, w, p.bottom - p.top);
    c.clip();
    if (this.opts.type === "footprint" && this.plotWidth / this.count >= 65)
      this.drawFootprints(p, from, to);
    else if (["line", "area"].includes(this.opts.type!)) {
      const points = plotIndices(this.closeValues, from, to, Math.ceil(w)).map(
        (i) => ({ x: this.x(i), y: this.y(this.view[i].close, p) }),
      );
      if (points.length) {
        c.beginPath();
        points.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
        if (this.opts.type === "area") {
          c.lineTo(points.at(-1)!.x, p.bottom);
          c.lineTo(points[0].x, p.bottom);
          c.closePath();
          const g = c.createLinearGradient(0, p.top, 0, p.bottom);
          g.addColorStop(0, t.accent);
          g.addColorStop(1, t.background);
          c.save();
          c.globalAlpha = 0.25;
          c.fillStyle = g;
          c.fill();
          c.restore();
        }
        c.beginPath();
        points.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)));
        c.strokeStyle = t.accent;
        c.lineWidth = 1.8;
        c.stroke();
      }
    } else
      buckets.forEach(({ bar: b, index }) => {
        const x = this.x(index),
          color = b.close >= b.open ? t.up : t.down,
          body = Math.max(1, Math.min(20, (w / this.count) * 0.68)),
          a = this.y(b.open, p),
          z = this.y(b.close, p);
        this.line(x, this.y(b.high, p), x, this.y(b.low, p), color);
        if (this.opts.type === "ohlc") {
          this.line(x - body / 2, a, x, a, color);
          this.line(x, z, x + body / 2, z, color);
        } else {
          c.fillStyle =
            this.opts.type === "hollow" && b.close >= b.open
              ? t.background
              : color;
          c.strokeStyle = color;
          c.fillRect(
            x - body / 2,
            Math.min(a, z),
            body,
            Math.max(1, Math.abs(a - z)),
          );
          c.strokeRect(
            x - body / 2,
            Math.min(a, z),
            body,
            Math.max(1, Math.abs(a - z)),
          );
        }
      });
    for (const r of priceResults) this.plot(r, p, from, to);
    this.drawVolumeProfile(p);
    this.drawAnnotations(p);
    if (this.opts.type !== "renko")
      for (const marker of this.markers) {
        if (
          !this.view.length ||
          marker.time < this.view[0].time ||
          marker.time > this.view.at(-1)!.time
        )
          continue;
        const index = this.indexAt(marker.time),
          bar = this.view[index],
          x = this.x(index);
        if (x < 0 || x > w) continue;
        const above = marker.position === "above",
          y = this.y(above ? bar.high : bar.low, p) + (above ? -14 : 14);
        c.fillStyle = marker.color ?? t.accent;
        c.beginPath();
        c.arc(x, y, 4, 0, Math.PI * 2);
        c.fill();
        this.text(
          marker.text,
          x + 7,
          y + (above ? -5 : 13),
          marker.color ?? t.accent,
        );
      }
    c.restore();
    for (const pane of this.panes.slice(1)) {
      c.save();
      c.beginPath();
      c.rect(0, pane.top, w, pane.bottom - pane.top);
      c.clip();
      if (pane.kind === "volume")
        buckets.forEach(({ bar: b, index }) => {
          if (b.volume === undefined) return;
          const x = this.x(index),
            y = this.y(b.volume, pane);
          c.fillStyle = b.close >= b.open ? t.up : t.down;
          c.globalAlpha = 0.53;
          c.fillRect(
            x - (w / this.count) * 0.32,
            y,
            Math.max(1, (w / this.count) * 0.64),
            pane.bottom - y,
          );
        });
      else this.plot(pane.study!, pane, from, to);
      c.restore();
    }
    this.line(w, 0, w, this.height, t.border);
    const labelCount = Math.max(2, Math.min(6, Math.floor(w / 150)));
    for (let j = 0; j < labelCount; j++) {
      const index = Math.min(
          this.view.length - 1,
          Math.floor(this.start + ((this.count - 1) * j) / (labelCount - 1)),
        ),
        b = this.view[index];
      if (b)
        this.text(
          new Intl.DateTimeFormat("en-GB", {
            timeZone: this.opts.timezone,
            month: "short",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          }).format(b.time * 1000),
          Math.min(w - 50, Math.max(45, this.x(index))),
          this.height - 8,
          t.muted,
          "center",
        );
    }
    const last = this.view.at(-1);
    if (last) {
      const y = this.y(last.close, p);
      if (y >= p.top && y <= p.bottom) {
        this.line(0, y, w, y, last.close >= last.open ? t.up : t.down, [3, 4]);
        c.fillStyle = last.close >= last.open ? t.up : t.down;
        c.fillRect(w, y - 9, 76, 18);
        this.text(
          last.close.toFixed(this.opts.precision),
          w + 6,
          y + 4,
          t.background,
        );
      }
      this.text(
        `${this.opts.instrument ?? "Financial chart"}  ·  ${this.opts.type === "renko" ? "DERIVED RENKO · studies hidden" : this.opts.type === "heikin-ashi" ? "HEIKIN ASHI · studies on source OHLC" : this.opts.type === "footprint" ? "FOOTPRINT · SELL × BUY" : "OHLC"}`,
        10,
        14,
        t.text,
      );
    } else this.text("No data — connect a feed or setData()", 24, 55, t.text);
    this.text("MALKARI", w - 10, p.bottom - 10, t.border, "right");
    this.renderCrosshair();
    this.performanceStats = {
      lastRenderMs: performance.now() - started,
      frames: this.performanceStats.frames + 1,
      visibleBars: visible.length,
      retainedBars: this.data().length,
    };
  }
  setTradeData(trades: readonly Trade[], settings: FlowOptions): void {
    this.alive();
    const data = validateTrades(trades),
      config = validateFlowOptions(settings);
    const bins = new Set<number>();
    for (const trade of data) {
      const index = Math.floor(trade.price / config.binSize + 1e-9);
      if (!Number.isSafeInteger(index))
        throw new RangeError("Price bins exceed numeric precision.");
      bins.add(index);
      if (bins.size > 2000)
        throw new RangeError(
          "At most 2,000 occupied price bins; increase bin size.",
        );
    }
    this.trades = data;
    this.flowOptions = config;
    this.flowRevision++;
    this.flowCache = null;
    this.schedule();
  }
  setVolumeProfileVisible(visible: boolean): void {
    this.alive();
    this.profileVisible = visible;
    this.schedule();
  }
  getFlowSnapshot(): FlowSnapshot | null {
    return structuredClone(this.flowSnapshot());
  }
  private flowSnapshot(): FlowSnapshot | null {
    this.alive();
    this.prepare();
    const bars = this.data(),
      range = this.getVisibleRange();
    if (!this.flowOptions || !range || !bars.length) return null;
    const from = range.from,
      to = Math.min(range.to, bars.at(-1)!.time) + this.flowOptions.barSeconds,
      key = JSON.stringify([from, to, this.flowRevision]);
    if (!this.flowCache || this.flowCache.key !== key) {
      const lower = (time: number) => {
        let lo = 0,
          hi = this.trades.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (this.trades[mid].time < time) lo = mid + 1;
          else hi = mid;
        }
        return lo;
      };
      this.flowCache = {
        key,
        value: analyzeFlow(
          this.trades.slice(lower(from), lower(to)),
          this.flowOptions,
        ),
      };
    }
    return this.flowCache.value;
  }
  clearTradeData(): void {
    this.alive();
    this.trades = [];
    this.flowOptions = null;
    this.flowCache = null;
    this.flowRevision++;
    this.schedule();
  }
  private drawFootprints(p: Pane, from: number, to: number) {
    const flow = this.flowSnapshot();
    if (!flow?.tradeCount) {
      this.text(
        "Footprint needs individual trades with aggressor side.",
        12,
        p.top + 25,
        this.theme.muted,
      );
      return;
    }
    const map = new Map(flow.bars.map((b) => [b.time, b])),
      c = this.ctx,
      column = this.plotWidth / this.count;
    c.save();
    c.font = "10px ui-monospace, monospace";
    for (let i = from; i < to; i++) {
      const source = this.view[i],
        bar = map.get(
          Math.floor(source.time / this.flowOptions!.barSeconds) *
            this.flowOptions!.barSeconds,
        );
      if (!bar) continue;
      const x = this.x(i),
        bodyX = x - column * 0.42;
      this.line(
        bodyX,
        this.y(source.high, p),
        bodyX,
        this.y(source.low, p),
        source.close >= source.open ? this.theme.up : this.theme.down,
      );
      const peak = Math.max(...bar.levels.map((l) => l.volume));
      for (const level of bar.levels) {
        const top = this.y(level.high, p),
          bottom = this.y(level.low, p),
          height = bottom - top,
          mid = (top + bottom) / 2;
        const positive = level.delta >= 0;
        c.globalAlpha =
          0.08 + (0.19 * Math.abs(level.delta)) / (level.buy + level.sell || 1);
        c.fillStyle =
          level.buy + level.sell === 0
            ? this.theme.muted
            : positive
              ? this.theme.up
              : this.theme.down;
        c.fillRect(
          x - column * 0.36,
          top,
          column * 0.74,
          Math.max(1, height - 1),
        );
        c.globalAlpha = 1;
        if (level.volume === peak) {
          c.strokeStyle = "#cda868";
          c.lineWidth = 0.7;
          c.strokeRect(
            x - column * 0.36,
            top,
            column * 0.74,
            Math.max(1, height - 1),
          );
        }
        if (height >= 11) {
          this.text(
            this.format(level.sell, "volume"),
            x - 5,
            mid + 3,
            this.theme.down,
            "right",
          );
          this.text(
            this.format(level.buy, "volume"),
            x + 5,
            mid + 3,
            this.theme.up,
            "left",
          );
        }
      }
      this.text(
        "Δ " + this.format(bar.delta, "volume"),
        x,
        p.bottom - 4,
        bar.delta >= 0 ? this.theme.up : this.theme.down,
        "center",
      );
    }
    c.restore();
  }
  private drawVolumeProfile(p: Pane) {
    if (
      !this.profileVisible ||
      this.opts.type === "renko" ||
      this.opts.type === "heikin-ashi"
    )
      return;
    const flow = this.flowSnapshot();
    if (!flow?.profile.levels.length) return;
    const c = this.ctx,
      w = this.plotWidth,
      maximum = Math.max(...flow.profile.levels.map((l) => l.volume));
    c.save();
    c.globalAlpha = 0.62;
    for (const level of flow.profile.levels) {
      const top = this.y(level.high, p),
        bottom = this.y(level.low, p),
        width = (level.volume / maximum) * Math.min(w * 0.23, 160),
        sell = (level.sell / level.volume) * width,
        buy = (level.buy / level.volume) * width;
      if (bottom < p.top || top > p.bottom) continue;
      c.fillStyle = this.theme.down;
      c.fillRect(w - width, top, sell, Math.max(1, bottom - top - 1));
      c.fillStyle = this.theme.up;
      c.fillRect(w - width + sell, top, buy, Math.max(1, bottom - top - 1));
      c.fillStyle = this.theme.muted;
      c.fillRect(
        w - width + sell + buy,
        top,
        Math.max(0, width - sell - buy),
        Math.max(1, bottom - top - 1),
      );
    }
    c.globalAlpha = 1;
    for (const [label, value] of [
      ["POC", flow.profile.poc],
      ["VAH", flow.profile.valueAreaHigh],
      ["VAL", flow.profile.valueAreaLow],
    ] as const)
      if (value !== null) {
        const y = this.y(value, p);
        this.line(
          w - Math.min(w * 0.25, 170),
          y,
          w,
          y,
          label === "POC" ? "#e1b773" : this.theme.muted,
          [4, 3],
        );
        this.text(
          label,
          w - 8,
          y - 4,
          label === "POC" ? "#e1b773" : this.theme.muted,
          "right",
        );
      }
    c.restore();
  }
  getTrendLens(time?: number | null) {
    this.alive();
    const bars = this.data();
    let index = bars.length - 1;
    if (time !== undefined && time !== null) {
      if (!Number.isFinite(time)) throw new TypeError("Invalid lens time.");
      let lo = 0,
        hi = bars.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (bars[mid].time <= time) lo = mid + 1;
        else hi = mid;
      }
      index = lo - 1;
    }
    return this.lensCache.at(bars, index, this.opts.timezone);
  }
  priceToCoordinate(price: number, paneIndex = 0): number | null {
    this.alive();
    if (!Number.isFinite(price)) throw new TypeError("Invalid price.");
    if (!this.panes.length) this.render();
    const p = this.panes[paneIndex];
    return p && (!p.log || price > 0) ? this.y(price, p) : null;
  }
  coordinateToPrice(y: number, paneIndex = 0): number | null {
    this.alive();
    if (!Number.isFinite(y)) throw new TypeError("Invalid coordinate.");
    if (!this.panes.length) this.render();
    const p = this.panes[paneIndex];
    return p ? this.priceAt(y, p) : null;
  }
  timeToCoordinate(time: number): number | null {
    this.alive();
    this.prepare();
    if (!Number.isFinite(time)) throw new TypeError("Invalid time.");
    return this.view.length ? this.x(this.indexAt(time)) : null;
  }
  coordinateToTime(x: number): number | null {
    this.alive();
    this.prepare();
    if (!Number.isFinite(x)) throw new TypeError("Invalid coordinate.");
    const i = Math.floor(this.start + (x / this.plotWidth) * this.count);
    return this.view[i]?.time ?? null;
  }
  getPerformance() {
    return { ...this.performanceStats };
  }
  getStudyValues() {
    this.alive();
    this.prepare();
    return this.results.map((r) => ({
      id: r.id,
      type: r.type,
      pane: r.pane,
      plots: r.plots.map((p) => ({
        name: p.name,
        color: p.color,
        value: p.values.at(-1) ?? null,
      })),
    }));
  }
  private format(value: number, kind: string) {
    if (kind !== "price" && Math.abs(value) >= 1e6)
      return (value / 1e6).toFixed(1) + "m";
    if (kind !== "price" && Math.abs(value) >= 1e3)
      return (value / 1e3).toFixed(1) + "k";
    return value.toFixed(kind === "price" ? this.opts.precision : 1);
  }
  private plot(result: StudyResult, p: Pane, from: number, to: number) {
    const c = this.ctx;
    for (const plot of result.plots) {
      c.strokeStyle = plot.color;
      c.lineWidth = 1.5;
      c.beginPath();
      let connected = false;
      for (const i of plotIndices(
        plot.values,
        from,
        to,
        Math.ceil(this.plotWidth),
      )) {
        const value = plot.values[i];
        if (value === null || value === undefined || (p.log && value <= 0)) {
          connected = false;
          continue;
        }
        const x = this.x(i),
          y = this.y(value, p);
        if (plot.histogram) {
          c.fillStyle = value >= 0 ? this.theme.up : this.theme.down;
          const zero = this.y(0, p);
          c.fillRect(
            x - (this.plotWidth / this.count) * 0.3,
            Math.min(y, zero),
            Math.max(1, (this.plotWidth / this.count) * 0.6),
            Math.max(1, Math.abs(y - zero)),
          );
        } else {
          if (connected) c.lineTo(x, y);
          else c.moveTo(x, y);
          connected = true;
        }
      }
      if (!plot.histogram) c.stroke();
    }
  }
  private indexAt(time: number) {
    if (!this.view.length) return -1;
    let lo = 0,
      hi = this.view.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.view[mid].time < time) lo = mid + 1;
      else hi = mid;
    }
    return lo > 0 &&
      Math.abs(this.view[lo - 1].time - time) <
        Math.abs(this.view[lo].time - time)
      ? lo - 1
      : lo;
  }
  private drawingGeometry(d: Drawing, p: Pane) {
    const a = {
        x: this.x(this.indexAt(d.points[0].time)),
        y: this.y(d.points[0].price, p),
      },
      last = d.points[1] ?? d.points[0],
      b = { x: this.x(this.indexAt(last.time)), y: this.y(last.price, p) };
    let start = { ...a },
      end = { ...b };
    if (d.type === "horizontal") {
      start = { x: 0, y: a.y };
      end = { x: this.plotWidth, y: a.y };
    }
    if (d.type === "vertical") {
      start = { x: a.x, y: p.top };
      end = { x: a.x, y: p.bottom };
    }
    if (d.type === "ray" || d.type === "extended") {
      const dx = b.x - a.x,
        dy = b.y - a.y;
      if (Math.abs(dx) < 0.01) {
        start = d.type === "extended" ? { x: a.x, y: p.top } : a;
        end = {
          x: a.x,
          y: d.type === "extended" || dy >= 0 ? p.bottom : p.top,
        };
      } else {
        const left = d.type === "extended" ? 0 : a.x,
          right =
            d.type === "extended"
              ? this.plotWidth
              : dx > 0
                ? this.plotWidth
                : 0;
        start = { x: left, y: a.y + ((left - a.x) * dy) / dx };
        end = { x: right, y: a.y + ((right - a.x) * dy) / dx };
      }
    }
    return { a, b, start, end };
  }
  private hitDrawing(
    q: { x: number; y: number },
    tolerance: number,
  ): { id: string; point: number | null } | null {
    const pane = this.panes[0];
    if (!pane || q.x > this.plotWidth || q.y < pane.top || q.y > pane.bottom)
      return null;
    const selected = this.drawings.find(
      (d) => d.id === this.selected && d.visible !== false,
    );
    if (selected)
      for (let i = 0; i < selected.points.length; i++) {
        const p = selected.points[i];
        if (
          Math.hypot(
            q.x - this.x(this.indexAt(p.time)),
            q.y - this.y(p.price, pane),
          ) <=
          tolerance + 3
        )
          return { id: selected.id, point: i };
      }
    for (const d of [...this.drawings].reverse()) {
      if (d.visible === false) continue;
      const { a, b, start, end } = this.drawingGeometry(d, pane);
      let hit = false;
      if (d.type === "rectangle" || d.type === "measure")
        hit =
          Math.min(
            distanceToSegment(q.x, q.y, a, { x: b.x, y: a.y }),
            distanceToSegment(q.x, q.y, { x: b.x, y: a.y }, b),
            distanceToSegment(q.x, q.y, b, { x: a.x, y: b.y }),
            distanceToSegment(q.x, q.y, { x: a.x, y: b.y }, a),
          ) <= tolerance;
      else if (d.type === "ellipse") {
        const rx = Math.abs(b.x - a.x) / 2,
          ry = Math.abs(b.y - a.y) / 2;
        if (rx && ry)
          hit =
            Math.abs(
              Math.hypot(
                (q.x - (a.x + b.x) / 2) / rx,
                (q.y - (a.y + b.y) / 2) / ry,
              ) - 1,
            ) *
              Math.min(rx, ry) <=
            tolerance;
      } else if (d.type === "text")
        hit =
          q.x >= a.x - tolerance &&
          q.x <= a.x + (d.label ?? "Note").length * 8 + tolerance &&
          Math.abs(q.y - a.y) < 18;
      else if (d.type === "fibonacci")
        hit = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1].some(
          (r) =>
            distanceToSegment(
              q.x,
              q.y,
              { x: a.x, y: a.y + (b.y - a.y) * r },
              { x: b.x, y: a.y + (b.y - a.y) * r },
            ) <= tolerance,
        );
      else hit = distanceToSegment(q.x, q.y, start, end) <= tolerance;
      if (hit) return { id: d.id, point: null };
    }
    return null;
  }
  private drawingAnchor(q: { x: number; y: number }) {
    const pane = this.panes[0],
      index = Math.max(
        0,
        Math.min(
          this.view.length - 1,
          Math.floor(this.start + (q.x / this.plotWidth) * this.count),
        ),
      ),
      bar = this.view[index];
    if (!pane || !bar) return null;
    const y = Math.max(pane.top, Math.min(pane.bottom, q.y));
    let price = this.priceAt(y, pane);
    if (this.magnet)
      price = [bar.open, bar.high, bar.low, bar.close].sort(
        (a, b) => Math.abs(this.y(a, pane) - y) - Math.abs(this.y(b, pane) - y),
      )[0];
    return { time: bar.time, price };
  }
  private drawAnnotations(p: Pane) {
    const c = this.ctx,
      w = this.plotWidth;
    for (const a of this.alerts) {
      const y = this.y(a.price, p);
      if (y >= p.top && y <= p.bottom) {
        this.line(0, y, w, y, this.theme.accent, [5, 5]);
        this.text(
          `ALERT ${a.direction} ${a.price.toFixed(this.opts.precision)}`,
          8,
          y - 5,
          this.theme.accent,
        );
      }
    }
    const all = [...this.drawings];
    if (
      this.anchor &&
      this.hover !== null &&
      this.hoverY !== null &&
      this.view[this.hover]
    )
      all.push({
        id: "__preview",
        type: this.tool === "pan" ? "trend" : this.tool,
        points: [
          this.anchor,
          {
            time: this.view[this.hover].time,
            price: Math.max(Number.MIN_VALUE, this.priceAt(this.hoverY, p)),
          },
        ],
        color: this.drawingStyle.color ?? this.theme.accent,
        dash: "dashed",
      });
    for (const d of all) {
      if (d.visible === false) continue;
      const { a, b, start, end } = this.drawingGeometry(d, p),
        color = d.color ?? "#e9bd75",
        dash = d.dash === "dotted" ? [2, 4] : d.dash === "dashed" ? [7, 4] : [];
      c.save();
      c.lineWidth = d.lineWidth ?? 1.5;
      if (
        [
          "horizontal",
          "vertical",
          "trend",
          "ray",
          "extended",
          "arrow",
        ].includes(d.type)
      ) {
        this.line(start.x, start.y, end.x, end.y, color, dash);
        if (d.type === "arrow") {
          const angle = Math.atan2(end.y - start.y, end.x - start.x);
          this.line(
            end.x,
            end.y,
            end.x - 12 * Math.cos(angle - 0.45),
            end.y - 12 * Math.sin(angle - 0.45),
            color,
          );
          this.line(
            end.x,
            end.y,
            end.x - 12 * Math.cos(angle + 0.45),
            end.y - 12 * Math.sin(angle + 0.45),
            color,
          );
        }
      } else if (d.type === "rectangle" || d.type === "measure") {
        c.fillStyle = color;
        c.globalAlpha = 0.08;
        c.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
        c.globalAlpha = 1;
        c.strokeStyle = color;
        c.setLineDash(dash);
        c.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
        c.setLineDash([]);
        if (d.type === "measure") {
          const change = (d.points[1].price / d.points[0].price - 1) * 100,
            bars = Math.abs(
              this.indexAt(d.points[1].time) - this.indexAt(d.points[0].time),
            );
          this.text(
            `${change >= 0 ? "+" : ""}${change.toFixed(2)}% · ${bars} bars`,
            Math.min(a.x, b.x) + 6,
            Math.min(a.y, b.y) + 18,
            color,
          );
        }
      } else if (d.type === "ellipse") {
        c.strokeStyle = color;
        c.setLineDash(dash);
        c.beginPath();
        c.ellipse(
          (a.x + b.x) / 2,
          (a.y + b.y) / 2,
          Math.abs(b.x - a.x) / 2,
          Math.abs(b.y - a.y) / 2,
          0,
          0,
          Math.PI * 2,
        );
        c.stroke();
      } else if (d.type === "fibonacci")
        for (const ratio of [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1]) {
          const y = a.y + (b.y - a.y) * ratio;
          this.line(Math.min(a.x, b.x), y, Math.max(a.x, b.x), y, color, dash);
          this.text(
            `${ratio}  ${(d.points[0].price + (d.points[1].price - d.points[0].price) * ratio).toFixed(this.opts.precision)}`,
            Math.min(a.x, b.x) + 4,
            y - 4,
            color,
          );
        }
      if (d.type === "text") this.text(d.label ?? "Note", a.x + 4, a.y, color);
      else if (d.label)
        this.text(
          d.label + (d.locked ? " [locked]" : ""),
          a.x + 6,
          a.y - 8,
          color,
        );
      if (d.id === this.selected) {
        for (const point of d.points) {
          const x = this.x(this.indexAt(point.time)),
            y = this.y(point.price, p);
          c.fillStyle = d.locked ? this.theme.muted : this.theme.background;
          c.strokeStyle = color;
          c.lineWidth = 2;
          c.setLineDash([]);
          c.beginPath();
          c.arc(x, y, 5, 0, Math.PI * 2);
          c.fill();
          c.stroke();
        }
      }
      c.restore();
    }
    if (this.anchor) {
      c.fillStyle = this.theme.accent;
      c.beginPath();
      c.arc(
        this.x(this.indexAt(this.anchor.time)),
        this.y(this.anchor.price, p),
        4,
        0,
        Math.PI * 2,
      );
      c.fill();
    }
  }
  private renderCrosshair() {
    const c = this.ink;
    c.clearRect(0, 0, this.width, this.height);
    if (this.hover === null || !this.view[this.hover] || !this.panes.length)
      return;
    const b = this.view[this.hover],
      x = this.x(this.hover),
      y = this.hoverY ?? this.y(b.close, this.panes[0]);
    c.strokeStyle = this.theme.crosshair;
    c.setLineDash([3, 4]);
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x, this.height - 25);
    c.moveTo(0, y);
    c.lineTo(this.plotWidth, y);
    c.stroke();
    c.setLineDash([]);
    const p = this.panes.find((p) => y >= p.top && y <= p.bottom);
    if (p) {
      c.font = `${this.opts.fontSize}px monospace`;
      c.fillStyle = this.theme.text;
      c.fillText(
        this.format(this.priceAt(y, p), p.kind),
        this.plotWidth + 5,
        y - 5,
      );
    }
  }
  setCrosshair(time: number | null): void {
    this.alive();
    this.prepare();
    this.hover = time === null ? null : this.indexAt(time);
    this.hoverY = null;
    this.renderCrosshair();
  }
  private bind() {
    const el = this.overlay;
    const bind = (
      type: string,
      fn: EventListener,
      opts?: AddEventListenerOptions,
    ) => {
      el.addEventListener(type, fn, opts);
      this.cleanup.push(() => el.removeEventListener(type, fn, opts));
    };
    const point = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    bind("pointerdown", ((e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      el.focus({ preventScroll: true });
      const q = point(e);
      if (e.pointerType === "touch") {
        const i = Math.floor(this.start + (q.x / this.plotWidth) * this.count);
        this.hover = this.view[i] ? i : null;
        this.hoverY = q.y;
        this.renderCrosshair();
        this.emit("crosshair", {
          time: this.hover === null ? null : this.view[i].time,
          candle: this.hover === null ? null : { ...this.view[i] },
        });
      }
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, q);
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.autoDensity = false;
        this.pinch = {
          distance: Math.hypot(a.x - b.x, a.y - b.y),
          count: this.count,
          index: this.start + ((a.x + b.x) / 2 / this.plotWidth) * this.count,
        };
        this.drag = null;
        if (this.drawDrag) {
          this.drawings = this.drawDrag.before;
          this.drawDrag = null;
          this.schedule();
        }
        return;
      }
      if (this.tool === "pan") {
        const hit = this.hitDrawing(q, e.pointerType === "touch" ? 14 : 8);
        if (hit) {
          this.selectDrawing(hit.id);
          const original = this.getSelectedDrawing()!;
          if (!original.locked)
            this.drawDrag = {
              ...hit,
              at: q,
              before: this.getDrawings(),
              original,
            };
          return;
        }
        this.selectDrawing(null);
        this.autoDensity = false;
        this.drag = { x: q.x, start: this.start };
      } else if (
        q.x <= this.plotWidth &&
        q.y >= this.panes[0]?.top &&
        q.y <= this.panes[0].bottom
      ) {
        const anchor = this.drawingAnchor(q);
        if (!anchor) return;
        if (drawingAnchorCount(this.tool) === 1 || this.anchor) {
          try {
            const id = crypto.randomUUID();
            this.addDrawing({
              ...this.drawingStyle,
              id,
              type: this.tool,
              points: this.anchor ? [this.anchor, anchor] : [anchor],
            });
            this.anchor = null;
            this.selectDrawing(id);
            this.setDrawingTool("pan");
          } catch (error) {
            this.fail(error);
          }
        } else this.anchor = anchor;
        this.schedule();
      }
    }) as EventListener);
    bind("pointermove", ((e: PointerEvent) => {
      const q = point(e);
      if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, q);
      if (this.pinch && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()],
          distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (distance > 0) {
          this.count = (this.pinch.count * this.pinch.distance) / distance;
          this.start =
            this.pinch.index - ((a.x + b.x) / 2 / this.plotWidth) * this.count;
          this.clampView();
          this.schedule();
          this.rangeChanged();
        }
        return;
      }
      if (this.drawDrag) {
        const edit = this.drawDrag,
          pane = this.panes[0],
          index = this.drawings.findIndex((d) => d.id === edit.id);
        if (index < 0) return;
        const anchor = this.drawingAnchor(q);
        if (!anchor) return;
        let points = edit.original.points.map((p) => ({ ...p }));
        if (edit.point !== null) points[edit.point] = anchor;
        else {
          const shift = Math.round(
              ((q.x - edit.at.x) / this.plotWidth) * this.count,
            ),
            startPrice = this.priceAt(edit.at.y, pane),
            price = this.priceAt(q.y, pane);
          points = points.map((p) => ({
            time: this.view[
              Math.max(
                0,
                Math.min(this.view.length - 1, this.indexAt(p.time) + shift),
              )
            ].time,
            price: pane.log
              ? (p.price * price) / startPrice
              : p.price + price - startPrice,
          }));
        }
        if (points.every((p) => p.price > 0 && Number.isFinite(p.price))) {
          this.drawings[index] = { ...edit.original, points };
          this.schedule();
        }
        return;
      }
      if (this.drag) {
        this.start =
          this.drag.start - ((q.x - this.drag.x) / this.plotWidth) * this.count;
        this.clampView();
        this.schedule();
        this.rangeChanged();
        return;
      }
      const i = Math.floor(this.start + (q.x / this.plotWidth) * this.count);
      this.hover = q.x <= this.plotWidth && this.view[i] ? i : null;
      this.hoverY = q.y;
      if (this.anchor) this.schedule();
      this.renderCrosshair();
      this.emit("crosshair", {
        time: this.hover === null ? null : this.view[i].time,
        candle: this.hover === null ? null : { ...this.view[i] },
      });
    }) as EventListener);
    const end = ((e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      this.drag =
        this.pointers.size === 1
          ? { x: [...this.pointers.values()][0].x, start: this.start }
          : null;
      this.pinch = null;
      if (this.drawDrag) {
        if (e.type === "pointercancel") {
          this.drawings = this.drawDrag.before;
        } else {
          this.drawingHistory.record(this.drawDrag.before);
          this.emit("drawing", this.getDrawings());
          this.emit("selection", this.getSelectedDrawing());
        }
        this.drawDrag = null;
        this.schedule();
      }
    }) as EventListener;
    bind("pointerup", end);
    bind("pointercancel", end);
    bind("lostpointercapture", end);
    bind("pointerleave", () => {
      if (!this.drag) {
        this.hover = null;
        this.renderCrosshair();
        this.emit("crosshair", { time: null, candle: null });
      }
    });
    bind(
      "wheel",
      ((e: WheelEvent) => {
        e.preventDefault();
        const r = el.getBoundingClientRect();
        this.zoom(
          Math.exp(Math.max(-0.3, Math.min(0.3, e.deltaY * 0.0015))),
          e.clientX - r.left,
        );
      }) as EventListener,
      { passive: false },
    );
    bind("dblclick", () => this.resetView());
    bind("keydown", ((e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) this.redoDrawing();
        else this.undoDrawing();
      } else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        this.selected
      ) {
        e.preventDefault();
        if (!this.getSelectedDrawing()?.locked)
          this.removeDrawing(this.selected);
      } else if (e.key === "Escape") {
        this.anchor = null;
        this.setDrawingTool("pan");
        this.schedule();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        this.zoom(0.8);
      } else if (e.key === "-") {
        e.preventDefault();
        this.zoom(1.25);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        this.start += (e.key === "ArrowLeft" ? -1 : 1) * this.count * 0.1;
        this.clampView();
        this.schedule();
        this.rangeChanged();
      }
    }) as EventListener);
  }
  startReplay(revealed = 1): void {
    this.alive();
    if (
      !Number.isInteger(revealed) ||
      revealed < 1 ||
      revealed > this.source.length
    )
      throw new RangeError(
        "Replay reveal count must be within the loaded history.",
      );
    this.replay = revealed;
    this.dirty = true;
    this.resetView();
    this.emitReplay();
  }
  stepReplay(bars = 1): void {
    this.alive();
    if (this.replay === null) throw new Error("Replay is not active.");
    if (!Number.isInteger(bars) || bars < 1)
      throw new RangeError("Replay step must be a positive integer.");
    this.replay = Math.min(this.source.length, this.replay + bars);
    this.dirty = true;
    this.resetView();
    this.emitReplay();
  }
  stopReplay(): void {
    this.alive();
    this.replay = null;
    this.dirty = true;
    this.resetView();
    this.emitReplay();
  }
  private emitReplay() {
    this.emit("replay", {
      active: this.replay !== null,
      revealed: this.data().length,
      total: this.source.length,
    });
  }
  saveLayout(): Layout {
    const { onError, ...o } = this.opts;
    return {
      version: 1,
      options: { ...o, colors: { ...o.colors } },
      studies: this.getStudies(),
      drawings: this.getDrawings(),
      alerts: this.getAlerts(),
    };
  }
  restoreLayout(input: Layout): void {
    this.alive();
    const value = validateLayout(input),
      next = options(value.options);
    this.opts = next;
    this.studies = value.studies;
    this.drawings = value.drawings;
    this.drawingHistory.clear();
    this.selected = null;
    this.alerts = value.alerts;
    if (this.source.length > next.maxBars!) {
      const cut =
        this.replay === null
          ? this.source.length - next.maxBars!
          : Math.max(0, this.replay - next.maxBars!);
      this.source = this.source.slice(cut, cut + next.maxBars!);
      if (this.replay !== null) this.replay -= cut;
    }
    this.anchor = null;
    this.dirty = true;
    this.resize();
    this.resetView();
  }
  exportCSV(): string {
    this.alive();
    return toCSV(this.data());
  }
  exportImage(): string {
    this.alive();
    this.render();
    return this.canvas.toDataURL("image/png");
  }
  destroy(): void {
    if (this.dead) return;
    this.dead = true;
    this.emit("destroy", undefined);
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    for (const fn of this.cleanup) fn();
    this.cleanup = [];
    this.listeners.clear();
    this.source = [];
    this.view = [];
    this.closeValues = [];
    this.closeFirst = undefined;
    this.closeLast = undefined;
    this.results = [];
    this.studies = [];
    this.drawings = [];
    this.alerts = [];
    this.markers = [];
    this.panes = [];
    this.plotBounds.clear();
    this.plotRanges = new PlotRanges();
    this.candleRanges = new CandleRanges();
    this.drawingHistory.clear();
    this.trades = [];
    this.flowCache = null;
    this.comparisons.clear();
    this.studyCache.clear();
    this.lensCache.clear();
  }
}
export const createChart = (
  container: HTMLElement | string,
  options: ChartOptions = {},
): FinancialChart => new FinancialChart(container, options);
