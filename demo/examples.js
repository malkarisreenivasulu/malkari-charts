import { generate, generateTrades } from "./data.js";
const { createChart, analyzePayoff } = window.MalkariCharts;
function drawingExample() {
  const bars = generate(100, 300, 260),
    chart = createChart("#drawing-example", {
      instrument: "EDITABLE DRAWINGS",
      priceOnlyAutoScale: true,
    });
  chart.setData(bars);
  chart.addStudy({ type: "ema", period: 20 });
  chart.addDrawing({
    id: "zone",
    type: "rectangle",
    points: [
      { time: bars[175].time, price: bars[175].high },
      { time: bars[210].time, price: bars[175].low },
    ],
    color: "#5cdbb2",
    label: "Editable zone",
    lineWidth: 2,
  });
  chart.addDrawing({
    id: "trend",
    type: "trend",
    points: [
      { time: bars[150].time, price: bars[150].low },
      { time: bars[245].time, price: bars[245].low },
    ],
    color: "#e6ba78",
    lineWidth: 2,
  });
  return chart;
}
function flowExample() {
  const bars = generate(100, 300, 260),
    chart = createChart("#flow-example", {
      instrument: "SYNTHETIC TRADE PROFILE",
      priceOnlyAutoScale: true,
    });
  chart.setData(bars);
  chart.setTradeData(generateTrades(bars, 300), {
    binSize: 0.2,
    barSeconds: 300,
    valueArea: 0.7,
  });
  chart.setVolumeProfileVisible(true);
  return chart;
}
function payoffExample(strangle = false) {
  const legs = [
    {
      kind: "put",
      side: "long",
      strike: strangle ? 95 : 100,
      premium: strangle ? 3 : 5,
      quantity: 1,
    },
    {
      kind: "call",
      side: "long",
      strike: strangle ? 105 : 100,
      premium: strangle ? 2 : 5,
      quantity: 1,
    },
  ];
  return analyzePayoff(legs, { from: 75, to: 125 });
}
function performanceExample() {
  const bars = Array.from({ length: 100000 }, (_, i) => {
    const close = 100 + Math.sin(i / 120) * 5 + Math.sin(i / 19);
    return {
      time: 1700000000 + i * 60,
      open: close - 0.15,
      high: close + 0.4,
      low: close - 0.4,
      close,
      volume: 1000 + (i % 500),
    };
  });
  const chart = createChart("#performance-example", {
    instrument: "100K SOURCE BARS",
    maxBars: 100000,
    showVolume: true,
  });
  chart.setData(bars);
  chart.addStudy({ type: "ema", period: 20 });
  chart.addStudy({ type: "rsi", period: 14 });
  chart.fitContent();
  return chart;
}
for (const [name, fn] of [
  ["drawing", drawingExample],
  ["flow", flowExample],
  ["payoff", payoffExample],
  ["performance", performanceExample],
])
  document.querySelector("#" + name + "-code").textContent = fn.toString();
const drawing = drawingExample(),
  flow = flowExample();
let performanceChart = null,
  profile = true;
document.querySelector("#example-tool").onchange = (e) =>
  drawing.setDrawingTool(e.target.value);
document.querySelector("#example-undo").onclick = () => drawing.undoDrawing();
document.querySelector("#example-redo").onclick = () => drawing.redoDrawing();
document.querySelector("#example-lock").onclick = () => {
  const d = drawing.getSelectedDrawing();
  if (d) drawing.updateDrawing(d.id, { locked: !d.locked });
};
drawing.on("selection", (d) => {
  document.querySelector("#drawing-status").textContent = d
    ? `Selected ${d.type} · ${d.locked ? "locked" : "drag handles to edit"} · ${drawing.getDrawings().length} objects`
    : "No selected object.";
  document.querySelector("#example-tool").value = "pan";
});
function flowReadout() {
  const value = flow.getFlowSnapshot();
  if (value)
    document.querySelector("#flow-status").textContent =
      `${value.tradeCount.toLocaleString()} trades · POC ${value.profile.poc?.toFixed(2) ?? "—"} · delta ${value.bars.reduce((s, b) => s + b.delta, 0).toLocaleString()} · unknown volume ${value.profile.totalVolume - value.profile.classifiedVolume}`;
}
flow.on("range", flowReadout);
document.querySelector("#example-profile").onclick = () => {
  profile = !profile;
  flow.setVolumeProfileVisible(profile);
};
document.querySelector("#example-flow-fit").onclick = () => flow.fitContent();
flowReadout();
function drawPayoff(strangle = false) {
  const value = payoffExample(strangle),
    root = document.querySelector("#payoff-example"),
    ns = "http://www.w3.org/2000/svg",
    svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 600 320");
  svg.setAttribute("role", "img");
  svg.setAttribute(
    "aria-label",
    "Expiration payoff of " + (strangle ? "long strangle" : "long straddle"),
  );
  const lo = Math.min(...value.points.map((p) => p.profit)),
    hi = Math.max(...value.points.map((p) => p.profit)),
    y = (v) => 270 - ((v - lo) / (hi - lo)) * 230;
  const zero = document.createElementNS(ns, "line");
  for (const [k, v] of Object.entries({
    x1: 25,
    x2: 575,
    y1: y(0),
    y2: y(0),
    stroke: "#657791",
    "stroke-dasharray": "4 5",
  }))
    zero.setAttribute(k, String(v));
  const path = document.createElementNS(ns, "path");
  path.setAttribute(
    "d",
    value.points
      .map(
        (p, i) =>
          `${i ? "L" : "M"} ${25 + (i / (value.points.length - 1)) * 550} ${y(p.profit)}`,
      )
      .join(" "),
  );
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "#5cdbb2");
  path.setAttribute("stroke-width", "2.5");
  svg.append(zero, path);
  root.replaceChildren(svg);
  document.querySelector("#payoff-status").textContent =
    `Net debit ${value.netPremium} · Maximum loss ${value.maxLoss} · Break-evens ${value.breakEvens.join(" / ")} · Maximum profit unbounded`;
  for (const id of ["straddle", "strangle"])
    document
      .querySelector("#example-" + id)
      .classList.toggle("selected", strangle === (id === "strangle"));
}
document.querySelector("#example-straddle").onclick = () => drawPayoff(false);
document.querySelector("#example-strangle").onclick = () => drawPayoff(true);
drawPayoff();
document.querySelector("#example-load").onclick = async () => {
  if (performanceChart) return;
  const button = document.querySelector("#example-load");
  button.disabled = true;
  button.textContent = "Loading…";
  await new Promise((r) =>
    requestAnimationFrame(() => requestAnimationFrame(r)),
  );
  const start = performance.now();
  performanceChart = performanceExample();
  await new Promise((r) =>
    requestAnimationFrame(() => requestAnimationFrame(r)),
  );
  const wall = performance.now() - start,
    stats = performanceChart.getPerformance();
  button.textContent = "100,000 bars loaded";
  document.querySelector("#perf-status").textContent =
    `${wall.toFixed(0)} ms load + first paint wait`;
  document.querySelector("#performance-status").textContent =
    `${stats.retainedBars.toLocaleString()} source bars · ${stats.lastRenderMs.toFixed(1)} ms renderer CPU on this browser · zoom preserves source bars. Not a competitor benchmark.`;
};
document.querySelector("#example-reset").onclick = () =>
  performanceChart?.resetView();
window.addEventListener("pagehide", () => {
  drawing.destroy();
  flow.destroy();
  performanceChart?.destroy();
});
window.examples = {
  drawing,
  flow,
  get performanceChart() {
    return performanceChart;
  },
};
