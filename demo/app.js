const { createChart, studyTypes, parseCSV, calculateStudy, linkCharts } =
  window.MalkariCharts;
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const names = {
  sma: "Simple MA",
  ema: "Exponential MA",
  wma: "Weighted MA",
  hma: "Hull MA",
  bollinger: "Bollinger Bands",
  vwap: "Session VWAP",
  supertrend: "Supertrend",
  rsi: "Relative Strength",
  macd: "MACD",
  adx: "ADX / DI",
  atr: "Average True Range",
  stochastic: "Stochastic",
  obv: "On Balance Volume",
  cci: "Commodity Channel",
  roc: "Rate of Change",
  donchian: "Donchian Channel",
};
const instruments = [
  {
    symbol: "RELIANCE",
    name: "Reliance Industries",
    base: 2940,
    exchange: "NSE",
  },
  { symbol: "NIFTY 50", name: "Nifty 50 Index", base: 24800, exchange: "NSE" },
  { symbol: "HDFCBANK", name: "HDFC Bank", base: 1740, exchange: "NSE" },
  { symbol: "AAPL", name: "Apple Inc.", base: 224, exchange: "NASDAQ" },
  { symbol: "MSFT", name: "Microsoft Corp.", base: 425, exchange: "NASDAQ" },
  {
    symbol: "BTCUSD",
    name: "Bitcoin / US Dollar",
    base: 97400,
    exchange: "CRYPTO",
  },
];
let seed = 93741;
const random = () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed / 4294967296;
};
export function generate(base = 2940, step = 300, n = 600, offset = 0) {
  seed = 93741 + offset;
  let price = base * 0.956;
  const start = Date.UTC(2026, 9, 12, 3, 45) / 1000;
  return Array.from({ length: n }, (_, i) => {
    const open = price;
    const drift = Math.sin(i / 46) * 0.0006 + 0.00008 + (i > 420 ? 0.00045 : 0);
    price = Math.max(
      base * 0.1,
      open * (1 + drift + (random() - 0.49) * 0.003),
    );
    const high = Math.max(open, price) * (1 + random() * 0.0014),
      low = Math.min(open, price) * (1 - random() * 0.0014);
    return {
      time: start + i * step,
      open,
      high,
      low,
      close: price,
      volume: Math.round(15000 + random() * 85000 + (i > 420 ? 18000 : 0)),
    };
  });
}
let instrument = instruments[0],
  interval = 300,
  bars = generate(),
  theme = "dark",
  simulation = null,
  play = null,
  replaying = false,
  second = null,
  unlink = null,
  comparison = false,
  importedData = false;
const chart = createChart("#chart", {
  instrument: instrument.symbol,
  timezone: "UTC",
  maxBars: 20000,
  onError: (message) => toast(message),
});
chart.addStudy({ id: "ema20", type: "ema", period: 20, color: "#82abff" });
chart.addStudy({
  id: "st",
  type: "supertrend",
  period: 10,
  multiplier: 3,
  color: "#c39bef",
});
chart.addStudy({ id: "vwap", type: "vwap", color: "#5bcdbf" });
chart.addStudy({ id: "rsi", type: "rsi", period: 14, color: "#c39bef" });
chart.addStudy({ id: "macd", type: "macd" });
let toastTimer;
function toast(message) {
  $("#toast").textContent = message;
  $("#toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").classList.remove("show"), 3400);
}
function download(name, url) {
  const a = document.createElement("a");
  a.download = name;
  a.href = url;
  a.click();
}
function file(name, text, type = "text/plain") {
  const u = URL.createObjectURL(new Blob([text], { type }));
  download(name, u);
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
function watches() {
  $("#symbols").replaceChildren(
    ...instruments.map((item, i) => {
      const data = generate(item.base, interval, 600, i * 173),
        last = data.at(-1),
        first = data[0],
        change = (last.close / first.close - 1) * 100;
      const button = document.createElement("button");
      button.className = `symbol ${item === instrument ? "active" : ""}`;
      button.innerHTML = `<span><strong>${item.symbol}</strong><small>${item.exchange} · synthetic</small></span><span>${last.close.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}<span class="${change >= 0 ? "up" : "down"}">${change >= 0 ? "+" : ""}${change.toFixed(2)}%</span></span>`;
      button.onclick = () => selectInstrument(item);
      return button;
    }),
  );
}
function quote(data) {
  const last = data.at(-1);
  if (!last) return;
  $("#price").textContent = last.close.toLocaleString("en-US", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  });
  const change = (last.close / data[0].close - 1) * 100;
  $("#change").textContent =
    `${change >= 0 ? "+" : ""}${change.toFixed(2)}% · ${importedData ? "from imported source" : "illustrative history"}`;
  $("#bar-count").textContent = data.length;
}
function stack() {
  const data = chart.getData();
  $("#study-count").textContent = chart.getStudies().length;
  $("#study-stack").replaceChildren(
    ...chart.getStudies().map((study) => {
      const result = calculateStudy(data, study),
        last = result.plots[0].values.at(-1),
        card = document.createElement("div");
      card.className = "study-card";
      const title = document.createElement("span");
      title.className = "study-name";
      const dot = document.createElement("i");
      dot.style.background = result.plots[0].color;
      title.append(
        dot,
        `${study.type.toUpperCase()}${study.period ? " " + study.period : ""}`,
      );
      const detail = document.createElement("small");
      detail.textContent = names[study.type];
      const value = document.createElement("b");
      value.textContent =
        last === null || last === undefined
          ? "Warming up"
          : last.toLocaleString("en-US", { maximumFractionDigits: 2 });
      detail.append(value);
      const remove = document.createElement("button");
      remove.textContent = "×";
      remove.title = `Remove ${names[study.type]}`;
      remove.onclick = () => {
        chart.removeStudy(study.id);
        stack();
      };
      card.append(title, detail, remove);
      return card;
    }),
  );
}
function syncSecond() {
  if (!second) return;
  second.setOptions({
    instrument: chart.getOptions().instrument + " · LINE",
    theme,
  });
  second.setData(chart.getData());
  const range = chart.getVisibleRange();
  if (range) second.setVisibleRange(range);
}
function stopSimulation() {
  clearInterval(simulation);
  simulation = null;
  $("#simulate").textContent = "▷ Simulate stream";
}
function stopPlay() {
  clearInterval(play);
  play = null;
  $("#replay-play").textContent = "▶";
}
function sourceLabel(text) {
  $(".source-badge").replaceChildren(
    document.createElement("i"),
    document.createTextNode(text),
  );
}
function selectInstrument(item) {
  importedData = false;
  $("#simulate").disabled = false;
  $("#compare").disabled = false;
  sourceLabel("SYNTHETIC DATA · NO MARKET CONNECTION");
  stopSimulation();
  stopPlay();
  if (replaying) chart.stopReplay();
  instrument = item;
  bars = generate(item.base, interval, 600, instruments.indexOf(item) * 173);
  chart.clearDrawings();
  for (const alert of chart.getAlerts()) chart.removeAlert(alert.id);
  chart.removeComparison("BENCHMARK");
  comparison = false;
  $("#compare").classList.remove("selected");
  chart.setOptions({ instrument: item.symbol, renkoSize: item.base * 0.002 });
  chart.setData(bars);
  $("#instrument").replaceChildren(document.createTextNode(item.symbol + " "));
  const small = document.createElement("small");
  small.textContent = item.name;
  $("#instrument").append(small);
  $("#exchange").textContent = `${item.exchange} · SIMULATION`;
  quote(bars);
  $("#alert-price").value = (bars.at(-1).close * 1.002).toFixed(2);
  stack();
  watches();
  renderAlerts();
  syncSecond();
}
chart.setData(bars);
watches();
quote(bars);
$("#alert-price").value = (bars.at(-1).close * 1.002).toFixed(2);
stack();
chart.on("crosshair", ({ candle }) => {
  const b = candle ?? chart.getData().at(-1);
  if (b)
    $("#ohlc").textContent =
      `O ${b.open.toFixed(2)}   H ${b.high.toFixed(2)}   L ${b.low.toFixed(2)}   C ${b.close.toFixed(2)}   V ${b.volume?.toLocaleString() ?? "—"}`;
});
chart.on("data", () => {
  quote(chart.getData());
  stack();
});
chart.on("alert", (event) => {
  const row = document.createElement("div");
  row.className = "alert-event";
  row.textContent = `Crossed ${event.alert.direction} ${event.alert.price.toFixed(2)} at ${event.candle.close.toFixed(2)}`;
  $("#alert-events").prepend(row);
  while ($("#alert-events").children.length > 4)
    $("#alert-events").lastChild.remove();
  toast(row.textContent);
});
chart.on("replay", (event) => {
  replaying = event.active;
  for (const id of ["replay-play", "replay-step", "replay-stop"])
    $("#" + id).disabled = !event.active;
  $("#replay-start").disabled = event.active;
  $("#simulate").disabled = event.active || importedData;
  $("#replay-status").textContent = event.active
    ? `${event.revealed} / ${event.total} source bars revealed`
    : "Reveal history. Study without future bars.";
  quote(chart.getData());
  stack();
  syncSecond();
  if (event.revealed === event.total) stopPlay();
});
$("#theme").onclick = () => {
  theme = theme === "dark" ? "light" : "dark";
  document.body.classList.toggle("light", theme === "light");
  chart.setOptions({ theme });
  second?.setOptions({ theme });
};
$("#chart-type").onchange = (e) => {
  chart.setOptions({
    type: e.target.value,
    renkoSize: instrument.base * 0.002,
  });
  chart.resetView();
  $("#render-mode").textContent = e.target.value.toUpperCase();
  $("#chart-note").textContent = ["heikin-ashi", "renko"].includes(
    e.target.value,
  )
    ? "DERIVED PRICE · SOURCE STUDIES"
    : "SOURCE OHLC · UTC";
  if (e.target.value === "renko")
    toast(
      "Close-only fixed-size Renko. Studies and volume hidden; bricks are derived prices.",
    );
};
$("#intervals").onclick = (e) => {
  const button = e.target.closest("[data-interval]");
  if (!button) return;
  interval = Number(button.dataset.interval);
  $$("#intervals button").forEach((b) =>
    b.classList.toggle("selected", b === button),
  );
  selectInstrument(instrument);
  toast("Generated a new synthetic series for this interval.");
};
$("#drawing-tools").onclick = (e) => {
  const button = e.target.closest("[data-tool]");
  if (!button) return;
  chart.setDrawingTool(button.dataset.tool);
  $$("[data-tool]").forEach((b) =>
    b.classList.toggle("selected", b === button),
  );
  if (button.dataset.tool !== "pan")
    toast(
      ["horizontal", "vertical"].includes(button.dataset.tool)
        ? "Click the price pane to place the line."
        : "Click two points in the price pane. Escape cancels.",
    );
};
$("#undo").onclick = () => {
  const last = chart.getDrawings().at(-1);
  if (last) chart.removeDrawing(last.id);
};
$("#clear").onclick = () => chart.clearDrawings();
$("#fit").onclick = () => chart.fitContent();
$("#scale").onclick = () => {
  const log = chart.getOptions().scale !== "log";
  chart.setOptions({ scale: log ? "log" : "linear" });
  $("#scale").classList.toggle("selected", log);
};
$("#snapshot").onclick = () =>
  download("malkari-chart.png", chart.exportImage());
$("#more").onclick = () => ($("#data-tools").hidden = !$("#data-tools").hidden);
$("#csv-export").onclick = () =>
  file("malkari-ohlcv.csv", chart.exportCSV(), "text/csv");
$("#csv-import").onchange = async (e) => {
  const selected = e.target.files[0];
  if (!selected) return;
  try {
    if (selected.size > 12e6)
      throw new Error("CSV is limited to 12 MB in this demo.");
    const imported = parseCSV(await selected.text());
    if (imported.length > 20000)
      throw new Error("Demo imports are limited to 20,000 bars.");
    stopSimulation();
    stopPlay();
    importedData = true;
    bars = imported;
    chart.clearDrawings();
    for (const alert of chart.getAlerts()) chart.removeAlert(alert.id);
    chart.removeComparison("BENCHMARK");
    comparison = false;
    $("#compare").classList.remove("selected");
    $("#compare").disabled = true;
    $("#simulate").disabled = true;
    chart.setOptions({ instrument: "IMPORTED CSV", type: "candlestick" });
    $("#chart-type").value = "candlestick";
    $("#render-mode").textContent = "CANDLESTICK";
    $("#instrument").textContent = "IMPORTED CSV";
    $("#exchange").textContent = "LOCAL FILE · USER DATA";
    sourceLabel("LOCAL CSV · PROCESSED IN YOUR BROWSER");
    chart.setData(imported);
    $("#alert-price").value = (bars.at(-1).close * 1.002).toFixed(2);
    renderAlerts();
    syncSecond();
    toast("CSV loaded locally. Nothing was uploaded.");
  } catch (error) {
    toast(error.message);
  }
  e.target.value = "";
};
$("#save-layout").onclick = () => {
  try {
    localStorage.setItem(
      "malkari-charts-layout-v1",
      JSON.stringify(chart.saveLayout()),
    );
    toast("Layout saved in this browser. No data or feed credentials stored.");
  } catch {
    toast("Browser storage is unavailable.");
  }
};
$("#load-layout").onclick = () => {
  try {
    const raw = localStorage.getItem("malkari-charts-layout-v1");
    if (!raw) throw new Error("Save a layout first.");
    chart.restoreLayout(JSON.parse(raw));
    const opts = chart.getOptions();
    theme = opts.theme;
    document.body.classList.toggle("light", theme === "light");
    $("#chart-type").value = opts.type;
    $("#scale").classList.toggle("selected", opts.scale === "log");
    $("#render-mode").textContent = opts.type.toUpperCase();
    stack();
    renderAlerts();
    toast("Layout restored.");
  } catch (e) {
    toast(e.message);
  }
};
$("#compare").onclick = () => {
  comparison = !comparison;
  $("#compare").classList.toggle("selected", comparison);
  if (comparison) {
    chart.addComparison(
      "BENCHMARK",
      generate(instrument.base, interval, bars.length, 531).map((b) => ({
        time: b.time,
        value: b.close,
      })),
      "#e3b96f",
    );
    toast(
      "Synthetic benchmark · exact timestamp matches, rebased performance %.",
    );
  } else chart.removeComparison("BENCHMARK");
};
$("#linked").onclick = () => {
  if (second) {
    unlink?.();
    second.destroy();
    second = null;
    $("#chart-two").hidden = true;
    $("#linked").classList.remove("selected");
    return;
  }
  $("#chart-two").hidden = false;
  second = createChart("#chart-two", {
    type: "line",
    theme,
    instrument: chart.getOptions().instrument + " · LINE",
    showVolume: false,
  });
  second.addStudy({ type: "adx", period: 14 });
  syncSecond();
  unlink = linkCharts([chart, second]);
  $("#linked").classList.add("selected");
  toast("Two views linked by UTC ranges and crosshairs.");
};
$("#replay-start").onclick = () => {
  stopSimulation();
  chart.startReplay(Math.min(100, chart.getData().length));
};
$("#replay-step").onclick = () => chart.stepReplay(1);
$("#replay-stop").onclick = () => {
  stopPlay();
  chart.stopReplay();
};
$("#replay-play").onclick = () => {
  if (play) {
    stopPlay();
    return;
  }
  $("#replay-play").textContent = "Ⅱ";
  play = setInterval(() => chart.stepReplay(1), 180);
};
$("#simulate").onclick = () => {
  if (simulation) {
    stopSimulation();
    return;
  }
  $("#simulate").textContent = "Ⅱ Stop simulation";
  toast("Synthetic full-bar updates. This is not live market data.");
  simulation = setInterval(() => {
    const last = chart.getData().at(-1);
    if (!last) return;
    const close = last.close * (1 + (random() - 0.45) * 0.003);
    const bar = {
      time: last.time + interval,
      open: last.close,
      close,
      high: Math.max(last.close, close) * (1 + random() * 0.001),
      low: Math.min(last.close, close) * (1 - random() * 0.001),
      volume: Math.round(30000 + random() * 70000),
    };
    chart.update(bar, { confirmed: true });
    bars = chart.getData();
    if (second) second.update(bar, { confirmed: true });
  }, 950);
};
function renderAlerts() {
  $("#alert-list").replaceChildren(
    ...chart.getAlerts().map((alert) => {
      const row = document.createElement("div");
      row.className = "alert-item";
      const text = document.createElement("span");
      text.textContent = `${alert.direction} ${alert.price.toFixed(2)}`;
      const remove = document.createElement("button");
      remove.textContent = "×";
      remove.title = "Remove alert";
      remove.onclick = () => {
        chart.removeAlert(alert.id);
        renderAlerts();
      };
      row.append(text, remove);
      return row;
    }),
  );
}
$("#alert-add").onclick = () => {
  try {
    chart.addAlert({
      id: crypto.randomUUID(),
      price: Number($("#alert-price").value),
      direction: $("#alert-direction").value,
    });
    renderAlerts();
    toast(
      "Local alert created. Start simulation to evaluate future crossings.",
    );
  } catch (e) {
    toast(e.message);
  }
};
let selectedStudy = "adx";
function studyChoices() {
  $("#study-choices").replaceChildren(
    ...studyTypes.map((type) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = type.toUpperCase();
      b.title = names[type];
      b.classList.toggle("selected", type === selectedStudy);
      b.onclick = () => {
        selectedStudy = type;
        $("#study-period").value = ["adx", "rsi", "atr", "stochastic"].includes(
          type,
        )
          ? 14
          : type === "supertrend"
            ? 10
            : 20;
        studyChoices();
      };
      return b;
    }),
  );
}
studyChoices();
const openStudies = () => $("#studies-dialog").showModal();
$("#study-open").onclick = openStudies;
$("#add-study").onclick = openStudies;
$("#close-dialog").onclick = () => $("#studies-dialog").close();
$("#study-form").onsubmit = (e) => {
  e.preventDefault();
  try {
    const period = Number($("#study-period").value);
    chart.addStudy({
      type: selectedStudy,
      ...(!["vwap", "obv", "macd"].includes(selectedStudy) ? { period } : {}),
      ...(["supertrend", "bollinger"].includes(selectedStudy)
        ? { multiplier: Number($("#study-multiplier").value) }
        : {}),
      color: $("#study-color").value,
    });
    stack();
    $("#studies-dialog").close();
    toast(`${names[selectedStudy]} added.`);
  } catch (e) {
    toast(e.message);
  }
};
window.addEventListener("pagehide", () => {
  stopSimulation();
  stopPlay();
  unlink?.();
  second?.destroy();
  chart.destroy();
});
// A documented debug handle for examples and browser integration tests, containing synthetic data only.
window.demo = {
  chart,
  generate,
  get second() {
    return second;
  },
  get replaying() {
    return replaying;
  },
};
