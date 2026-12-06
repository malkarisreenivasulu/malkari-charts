import { generate, random, generateTrades, demoCalendar } from "./data.js";
export { generate };
const {
  createChart,
  studyTypes,
  studyCatalog,
  parseCSV,
  linkCharts,
  analyzeTrend,
  aggregateSessionBars,
  nextSessionTime,
  analyzePayoff,
  drawingTools,
} = window.MalkariCharts;
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const names = Object.fromEntries(studyCatalog.map((s) => [s.type, s.name]));
let tradeData = [],
  flowVisible = true,
  researchPanel = "lens",
  cursorTime = null,
  lastLens = null,
  editingStudy = null;
const instruments = [
  {
    symbol: "RELIANCE",
    name: "Reliance Industries",
    base: 2940,
    exchange: "NSE",
  },
  { symbol: "NIFTY 50", name: "Nifty 50 Index", base: 24800, exchange: "NSE" },
  { symbol: "HDFCBANK", name: "HDFC Bank", base: 1740, exchange: "NSE" },
  { symbol: "INFY", name: "Infosys", base: 1500, exchange: "NSE" },
  {
    symbol: "TCS",
    name: "Tata Consultancy Services",
    base: 3400,
    exchange: "NSE",
  },
  { symbol: "SBIN", name: "State Bank of India", base: 780, exchange: "NSE" },
];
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
  timezone: "Asia/Kolkata",
  maxBars: 20000,
  priceOnlyAutoScale: true,
  fontSize: 12,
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
chart.addStudy({ id: "adx", type: "adx", period: 14 });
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
  const configs = chart.getStudies(),
    values = new Map(chart.getStudyValues().map((v) => [v.id, v]));
  $("#study-count").textContent = configs.length;
  $("#study-stack").replaceChildren(
    ...configs.map((study) => {
      const result = values.get(study.id),
        last = result?.plots[0]?.value,
        card = document.createElement("div");
      card.className =
        "study-card" + (study.visible === false ? " is-hidden" : "");
      const title = document.createElement("span");
      title.className = "study-name";
      const dot = document.createElement("i");
      dot.style.background =
        study.color ?? result?.plots[0]?.color ?? "#8aaeff";
      title.append(
        dot,
        study.type.toUpperCase() + (study.period ? " " + study.period : ""),
      );
      const detail = document.createElement("small");
      detail.textContent = names[study.type];
      const value = document.createElement("b");
      value.textContent =
        last === null || last === undefined
          ? "Not available"
          : last.toLocaleString("en-US", { maximumFractionDigits: 2 });
      detail.append(value);
      const actions = document.createElement("div");
      actions.className = "study-actions";
      for (const [text, label, action] of [
        ["⚙", "Edit " + names[study.type], () => openStudy(study)],
        [
          "◉",
          "Toggle " + names[study.type],
          () => {
            chart.updateStudy(study.id, { visible: study.visible === false });
            stack();
          },
        ],
        [
          "×",
          "Remove " + names[study.type],
          () => {
            chart.removeStudy(study.id);
            stack();
          },
        ],
      ]) {
        const button = document.createElement("button");
        button.textContent = text;
        button.title = label;
        button.setAttribute("aria-label", label);
        button.onclick = action;
        actions.append(button);
      }
      card.append(title, detail, actions);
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
  chart.clearDrawings({ resetHistory: true });
  for (const alert of chart.getAlerts()) chart.removeAlert(alert.id);
  chart.removeComparison("BENCHMARK");
  comparison = false;
  $("#compare").classList.remove("selected");
  chart.setOptions({ instrument: item.symbol, renkoSize: item.base * 0.002 });
  if (item.symbol === "NIFTY 50") bars = bars.map(({ volume, ...b }) => b);
  chart.setData(bars);
  seedFlow();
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
chart.on("crosshair", ({ candle }) => {
  const b = candle ?? bars.at(-1);
  if ($("#lens-cursor").checked) {
    cursorTime = candle?.time ?? null;
    requestLens();
  }
  if (b)
    $("#ohlc").textContent =
      `O ${b.open.toFixed(2)}   H ${b.high.toFixed(2)}   L ${b.low.toFixed(2)}   C ${b.close.toFixed(2)}   V ${b.volume?.toLocaleString() ?? "—"}`;
});
chart.on("data", () => {
  scheduleResearch();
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
  const profileOn = flowVisible && e.target.value !== "footprint";
  chart.setVolumeProfileVisible(profileOn);
  $("#profile-toggle").classList.toggle("selected", profileOn);
  $("#render-mode").textContent = e.target.value.toUpperCase();
  $("#chart-note").textContent = ["heikin-ashi", "renko"].includes(
    e.target.value,
  )
    ? "DERIVED PRICE · SOURCE STUDIES"
    : "SOURCE OHLC · IST";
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
function chooseTool(tool) {
  chart.setDrawingTool(tool);
  $("#drawing-tool-select").value = tool;
  $$("[data-tool]").forEach((b) =>
    b.classList.toggle("selected", b.dataset.tool === tool),
  );
  if (tool !== "pan")
    toast(
      ["horizontal", "vertical", "text"].includes(tool)
        ? "Tap the price pane to place an anchor."
        : "Place two anchors. Then drag the object or its handles to edit.",
    );
}
$("#drawing-tools").onclick = (e) => {
  const button = e.target.closest("[data-tool]");
  if (button) chooseTool(button.dataset.tool);
};
$("#drawing-tool-select").onchange = (e) => chooseTool(e.target.value);
$("#undo").onclick = () => chart.undoDrawing();
$("#redo").onclick = () => chart.redoDrawing();
$("#clear").onclick = () => chart.clearDrawings();
$("#magnet").onclick = () => {
  const on = !$("#magnet").classList.contains("selected");
  $("#magnet").classList.toggle("selected", on);
  chart.setMagnet(on);
  toast(on ? "Anchors snap to the nearest OHLC price." : "Magnet disabled.");
};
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
    tradeData = [];
    chart.setTradeData([], { binSize: 1, barSeconds: interval });
    bars = imported;
    chart.clearDrawings({ resetHistory: true });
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
    selection(null);
    $("#price-fit").classList.toggle("selected", opts.priceOnlyAutoScale);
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
      time: nextSessionTime(last.time, interval, demoCalendar),
      open: last.close,
      close,
      high: Math.max(last.close, close) * (1 + random() * 0.001),
      low: Math.min(last.close, close) * (1 - random() * 0.001),
      ...(instrument.symbol === "NIFTY 50"
        ? {}
        : { volume: Math.round(30000 + random() * 70000) }),
    };
    chart.update(bar, { confirmed: true });
    bars = chart.getData();
    if (instrument.symbol !== "NIFTY 50")
      tradeData.push(...generateTrades([bar], interval));
    if (tradeData.length > 100000)
      tradeData.splice(0, tradeData.length - 100000);
    chart.setTradeData(tradeData, flowSettings());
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
let selectedStudy = "adx",
  favorites = new Set();
try {
  favorites = new Set(
    JSON.parse(localStorage.getItem("malkari-indicator-favorites") ?? "[]"),
  );
} catch {}
function studyChoices() {
  const search = $("#study-search").value.trim().toLowerCase(),
    category = $("#study-category").value,
    entries = studyCatalog.filter(
      (item) =>
        (category === "all" ||
          (category === "favorites" && favorites.has(item.type)) ||
          category === item.category) &&
        [item.type, item.name, item.description, item.category]
          .join(" ")
          .toLowerCase()
          .includes(search),
    );
  $("#study-choices").replaceChildren(
    ...entries.map((item) => {
      const row = document.createElement("div");
      row.className = "indicator-row";
      const choose = document.createElement("button");
      choose.type = "button";
      choose.dataset.study = item.type;
      choose.classList.toggle("selected", item.type === selectedStudy);
      const code = document.createElement("span");
      code.className = "code";
      code.textContent = item.type.toUpperCase();
      const name = document.createElement("span");
      name.textContent = item.name;
      const category = document.createElement("small");
      category.textContent = item.category;
      choose.append(code, name, category);
      choose.onclick = () => {
        selectedStudy = item.type;
        editingStudy = null;
        fillStudy(item);
        studyChoices();
      };
      const star = document.createElement("button");
      star.type = "button";
      star.className =
        "favorite" + (favorites.has(item.type) ? " selected" : "");
      star.textContent = favorites.has(item.type) ? "★" : "☆";
      star.setAttribute("aria-label", "Favorite " + item.name);
      star.onclick = () => {
        if (favorites.has(item.type)) favorites.delete(item.type);
        else favorites.add(item.type);
        try {
          localStorage.setItem(
            "malkari-indicator-favorites",
            JSON.stringify([...favorites]),
          );
        } catch {}
        studyChoices();
      };
      row.append(choose, star);
      return row;
    }),
  );
  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No indicators match this search.";
    $("#study-choices").append(empty);
  }
}
function fillStudy(definition, study = {}) {
  $("#study-title").textContent = definition.name;
  $("#study-category-label").textContent = definition.category.toUpperCase();
  $("#study-description").textContent = definition.description;
  for (const key of ["period", "multiplier", "fast", "slow", "signal"]) {
    const label = $(`[data-param="${key}"]`),
      input = $("#study-" + key);
    label.hidden = definition[key] === undefined;
    input.disabled = label.hidden;
    input.value = study[key] ?? definition[key] ?? 20;
  }
  $("#study-color").value = study.color ?? "#86aaff";
  $("#study-submit").textContent = editingStudy
    ? "Apply settings"
    : "Add to chart";
}
function openStudy(study) {
  editingStudy = study?.id ?? null;
  selectedStudy = study?.type ?? selectedStudy;
  $("#study-search").value = "";
  $("#study-category").value = "all";
  fillStudy(
    studyCatalog.find((s) => s.type === selectedStudy),
    study,
  );
  studyChoices();
  $("#studies-dialog").showModal();
  $("#study-search").focus();
}
$("#study-open").onclick = () => openStudy();
$("#add-study").onclick = () => openStudy();
$("#close-dialog").onclick = () => $("#studies-dialog").close();
$("#study-search").oninput = studyChoices;
$("#study-category").onchange = studyChoices;
$("#study-form").onsubmit = (e) => {
  e.preventDefault();
  try {
    const definition = studyCatalog.find((s) => s.type === selectedStudy),
      study = { type: selectedStudy, color: $("#study-color").value };
    for (const key of ["period", "multiplier", "fast", "slow", "signal"])
      if (definition[key] !== undefined)
        study[key] = Number($("#study-" + key).value);
    if (editingStudy) chart.updateStudy(editingStudy, study);
    else chart.addStudy(study);
    stack();
    $("#studies-dialog").close();
    toast(
      editingStudy ? "Study settings updated." : definition.name + " added.",
    );
  } catch (error) {
    toast(error.message);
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
function showPanel(panel) {
  researchPanel = panel;
  for (const button of $$("[data-panel]")) {
    const selected = button.dataset.panel === panel;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-selected", selected);
  }
  for (const name of ["lens", "flow", "options", "studies", "objects"])
    $("#" + name + "-panel").hidden = name !== panel;
  if (panel === "flow") renderFlow();
  if (panel === "lens") renderLens();
  if (panel === "objects") renderObjects();
}
$$("[data-panel]").forEach(
  (button) => (button.onclick = () => showPanel(button.dataset.panel)),
);
$("#inspect-intro").onclick = () => {
  showPanel("lens");
  $("#lens-cursor").checked = true;
  toast(
    "Move the crosshair. The lens explains the source history available at that candle.",
  );
};
let researchTimer = null,
  lensFrame = 0,
  latestResolutionKey = "",
  resolutionEvidence = [];
function scheduleResearch() {
  if (researchTimer) return;
  researchTimer = setTimeout(() => {
    researchTimer = null;
    quote(chart.getData());
    stack();
    if (researchPanel === "lens") renderLens();
    if (researchPanel === "flow") renderFlow();
  }, 100);
}
function requestLens() {
  if (lensFrame) return;
  lensFrame = requestAnimationFrame(() => {
    lensFrame = 0;
    if (researchPanel === "lens") renderLens();
  });
}
function renderLens() {
  const lens = chart.getTrendLens(
    $("#lens-cursor").checked ? cursorTime : null,
  );
  lastLens = lens;
  const summary = $("#lens-summary");
  summary.replaceChildren();
  const heading = document.createElement("div");
  heading.className = "lens-heading";
  heading.textContent =
    lens.regime === "warming-up"
      ? "Waiting for enough history"
      : lens.regime === "range"
        ? "Below ADX trend-strength threshold"
        : lens.regime === "mixed"
          ? "Trend strength, conflicting evidence"
          : "Trend-strength threshold met";
  const bias = document.createElement("div");
  bias.className =
    "lens-bias " +
    (lens.bias === "bullish" ? "up" : lens.bias === "bearish" ? "down" : "");
  bias.textContent =
    lens.bias === "balanced" ? "Balanced context" : lens.bias + " lean";
  const counts = document.createElement("div");
  counts.className = "lens-counts";
  counts.textContent = `${lens.bullish} upward · ${lens.bearish} downward · ${lens.unknown} unknown`;
  const meter = document.createElement("div");
  meter.className = "lens-meter";
  for (const evidence of lens.evidence.filter(
    (e) => e.label !== "ADX strength",
  )) {
    const part = document.createElement("span");
    part.className = evidence.stance;
    meter.append(part);
  }
  summary.append(heading, bias, counts, meter);
  $("#lens-time").textContent =
    lens.time === null
      ? "No source data"
      : new Intl.DateTimeFormat("en-IN", {
          timeZone: "Asia/Kolkata",
          dateStyle: "medium",
          timeStyle: "short",
          hour12: false,
        }).format(lens.time * 1000) +
        " IST · " +
        ($("#lens-cursor").checked && cursorTime !== null
          ? "historical cursor"
          : "latest revealed");
  $("#lens-evidence").replaceChildren(
    ...lens.evidence.map((e) => {
      const row = document.createElement("div");
      row.className = "evidence-row";
      const head = document.createElement("div"),
        name = document.createElement("span"),
        value = document.createElement("b");
      name.textContent = e.label;
      value.textContent =
        e.value === null
          ? "—"
          : e.value.toLocaleString("en-US", { maximumFractionDigits: 2 });
      value.className =
        e.stance === "bullish" ? "up" : e.stance === "bearish" ? "down" : "";
      head.append(name, value);
      const stance = document.createElement("span");
      stance.className = "stance " + e.stance;
      stance.textContent = e.stance;
      const description = document.createElement("p");
      description.textContent = e.explanation;
      row.append(head, stance, description);
      return row;
    }),
  );
  const key = [
    instrument.symbol,
    importedData,
    interval,
    lens.time,
    chart.getData().length,
  ].join("/");
  if (key !== latestResolutionKey) {
    latestResolutionKey = key;
    const data = chart
      .getData()
      .filter((b) => lens.time !== null && b.time <= lens.time);
    resolutionEvidence = [
      { label: "Source interval", lens },
      ...(importedData || interval >= 86400
        ? []
        : [5, 15].filter((factor) => interval * factor <= 86400)
      ).map((factor) => ({
        label: (interval * factor) / 60 + "m complete session groups",
        lens: analyzeTrend(
          aggregateSessionBars(data, interval, interval * factor, demoCalendar),
          "Asia/Kolkata",
        ),
      })),
    ];
  }
  $("#lens-resolutions").replaceChildren(
    ...resolutionEvidence.map((item) => {
      const row = document.createElement("div");
      row.className = "resolution";
      const label = document.createElement("span"),
        value = document.createElement("b");
      label.textContent = item.label;
      value.textContent =
        item.lens.regime === "warming-up" ? "Warming up" : item.lens.bias;
      value.className =
        item.lens.bias === "bullish"
          ? "up"
          : item.lens.bias === "bearish"
            ? "down"
            : "";
      row.append(label, value);
      return row;
    }),
  );
}
$("#lens-cursor").onchange = () => {
  cursorTime = null;
  renderLens();
};
$("#lens-export").onclick = () =>
  file(
    "malkari-evidence.json",
    JSON.stringify(lastLens ?? chart.getTrendLens(), null, 2),
    "application/json",
  );
function renderObjects() {
  const drawings = chart.getDrawings();
  $("#object-list").replaceChildren(
    ...drawings.map((d) => {
      const row = document.createElement("div");
      row.className = "object-row";
      const select = document.createElement("button");
      select.textContent = d.label || d.type[0].toUpperCase() + d.type.slice(1);
      select.classList.toggle(
        "selected",
        chart.getSelectedDrawing()?.id === d.id,
      );
      const detail = document.createElement("small");
      detail.textContent = d.type + (d.locked ? " · LOCKED" : " · editable");
      select.append(detail);
      select.onclick = () => chart.selectDrawing(d.id);
      const visibility = document.createElement("button");
      visibility.textContent = d.visible === false ? "○" : "◉";
      visibility.setAttribute("aria-label", "Toggle drawing visibility");
      visibility.onclick = () =>
        chart.updateDrawing(d.id, { visible: d.visible === false });
      row.append(select, visibility);
      return row;
    }),
  );
  if (!drawings.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent =
      "Your chart, your annotations. Choose a tool from the dropdown to get started.";
    $("#object-list").append(empty);
  }
  const history = chart.getDrawingHistory();
  $("#undo").disabled = !history.canUndo;
  $("#redo").disabled = !history.canRedo;
}
function selection(d) {
  $("#drawing-selection").hidden = !d;
  if (d) {
    $("#selection-name").textContent = d.type.toUpperCase();
    $("#drawing-color").value = /^#[a-f0-9]{6}$/i.test(d.color ?? "")
      ? d.color
      : "#e7bb78";
    $("#drawing-width").value = String(d.lineWidth ?? 2);
    $("#drawing-dash").value = d.dash ?? "solid";
    $("#drawing-label").value = d.label ?? "";
    $("#drawing-lock").textContent = d.locked ? "Unlock" : "Lock";
    $("#drawing-lock").classList.toggle("selected", !!d.locked);
    $("#drawing-delete").disabled = !!d.locked;
    $("#drawing-tool-select").value = "pan";
    $$("[data-tool]").forEach((b) =>
      b.classList.toggle("selected", b.dataset.tool === "pan"),
    );
  }
  renderObjects();
}
chart.on("selection", selection);
chart.on("drawing", () => {
  renderObjects();
  const selected = chart.getSelectedDrawing();
  if (!selected) $("#drawing-selection").hidden = true;
});
for (const [id, key, convert] of [
  ["drawing-color", "color", String],
  ["drawing-width", "lineWidth", Number],
  ["drawing-dash", "dash", String],
  ["drawing-label", "label", String],
])
  $("#" + id).onchange = (e) => {
    const d = chart.getSelectedDrawing();
    if (d) chart.updateDrawing(d.id, { [key]: convert(e.target.value) });
  };
$("#drawing-lock").onclick = () => {
  const d = chart.getSelectedDrawing();
  if (d) chart.updateDrawing(d.id, { locked: !d.locked });
};
$("#drawing-delete").onclick = () => {
  const d = chart.getSelectedDrawing();
  if (d && !d.locked) chart.removeDrawing(d.id);
};
$("#price-fit").onclick = () => {
  const on = !chart.getOptions().priceOnlyAutoScale;
  chart.setOptions({ priceOnlyAutoScale: on });
  $("#price-fit").classList.toggle("selected", on);
};
$("#fullscreen").onclick = async () => {
  const workspace = $(".workspace");
  if (workspace.classList.contains("expanded")) {
    workspace.classList.remove("expanded");
    return;
  }
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (workspace.requestFullscreen) await workspace.requestFullscreen();
    else workspace.classList.add("expanded");
  } catch {
    workspace.classList.add("expanded");
  }
};
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") $(".workspace").classList.remove("expanded");
});
$("#preset").onchange = (e) => {
  const presets = {
    trend: [
      { type: "ema", period: 20, color: "#8aaeff" },
      { type: "supertrend", period: 10, multiplier: 3, color: "#c4a1f5" },
      { type: "vwap", color: "#59d2ba" },
      { type: "rsi", period: 14, color: "#c4a1f5" },
      { type: "adx", period: 14 },
    ],
    momentum: [
      { type: "ema", period: 20 },
      { type: "rsi", period: 14 },
      { type: "macd" },
      { type: "stochastic", period: 14, signal: 3 },
    ],
    volatility: [
      { type: "bollinger", period: 20, multiplier: 2 },
      { type: "keltner", period: 20, multiplier: 2 },
      { type: "atr", period: 14 },
      { type: "choppiness", period: 14 },
    ],
    clean: [],
  };
  for (const s of chart.getStudies()) chart.removeStudy(s.id);
  for (const s of presets[e.target.value]) chart.addStudy(s);
  stack();
};
function metric(label, value, cls = "") {
  const node = document.createElement("div"),
    title = document.createElement("span"),
    number = document.createElement("b");
  title.textContent = label;
  number.textContent = value;
  number.className = cls;
  node.append(title, number);
  return node;
}
const fmt = (n, digits = 0) =>
  n === null
    ? "—"
    : n.toLocaleString("en-US", { maximumFractionDigits: digits });
function flowSettings() {
  return {
    binSize: Number($("#flow-bin").value),
    barSeconds: interval,
    anchorSeconds: 13500,
    valueArea: Number($("#flow-area").value),
  };
}
function seedFlow() {
  tradeData =
    instrument.symbol === "NIFTY 50" ? [] : generateTrades(bars, interval);
  $("#flow-bin").value = Number(
    Math.max(0.01, instrument.base * 0.0006).toPrecision(2),
  );
  chart.setTradeData(tradeData, flowSettings());
  chart.setVolumeProfileVisible(flowVisible);
  latestResolutionKey = "";
  scheduleResearch();
}
function renderFlow() {
  const flow = chart.getFlowSnapshot();
  const profile = flow?.profile;
  $("#flow-metrics").replaceChildren(
    metric("Visible trade volume", fmt(profile?.totalVolume ?? 0)),
    metric(
      "Classified volume",
      profile?.totalVolume
        ? ((profile.classifiedVolume / profile.totalVolume) * 100).toFixed(1) +
            "%"
        : "—",
    ),
    metric("POC", fmt(profile?.poc ?? null, 2)),
    metric(
      "Value area",
      profile?.valueAreaLow === null || !profile
        ? "—"
        : fmt(profile.valueAreaLow, 2) + " – " + fmt(profile.valueAreaHigh, 2),
    ),
  );
  const data = flow?.bars ?? [];
  const old = $("#footprint-bar").value;
  $("#footprint-bar").replaceChildren(
    ...data.slice(-100).map((b) => {
      const option = document.createElement("option");
      option.value = b.time;
      option.textContent =
        new Intl.DateTimeFormat("en-IN", {
          timeZone: "Asia/Kolkata",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).format(b.time * 1000) +
        " IST · Δ " +
        fmt(b.delta);
      return option;
    }),
  );
  if (data.some((b) => String(b.time) === old)) $("#footprint-bar").value = old;
  else $("#footprint-bar").value = String(data.at(-1)?.time ?? "");
  $("#footprint-bar").onchange = () => renderFootprint(flow);
  const svg = $("#cvd-chart");
  svg.replaceChildren();
  if (data.length) {
    const values = data.map((b) => b.cumulativeDelta),
      lo = Math.min(0, ...values),
      hi = Math.max(0, ...values),
      path = svgNode("path", {
        d: values
          .map(
            (v, i) =>
              `${i ? "L" : "M"} ${10 + (i / Math.max(1, data.length - 1)) * 280} ${90 - ((v - lo) / (hi - lo || 1)) * 80}`,
          )
          .join(" "),
        fill: "none",
        stroke: "#5cdbb2",
        "stroke-width": 2,
      });
    svg.append(
      svgNode("line", {
        x1: 10,
        y1: 90 - ((0 - lo) / (hi - lo || 1)) * 80,
        x2: 290,
        y2: 90 - ((0 - lo) / (hi - lo || 1)) * 80,
        stroke: "#697b95",
        "stroke-dasharray": "3 4",
      }),
      path,
    );
  }
  renderFootprint(flow);
}
function renderFootprint(flow) {
  const bar = flow?.bars.find(
    (b) => String(b.time) === $("#footprint-bar").value,
  );
  $("#footprint-levels").replaceChildren(
    ...(bar?.levels ?? [])
      .slice()
      .reverse()
      .map((l) => {
        const row = document.createElement("div");
        row.className = "footprint-row";
        for (const text of [
          fmt(l.sell),
          fmt((l.low + l.high) / 2, 2),
          fmt(l.buy),
        ]) {
          const span = document.createElement("span");
          span.textContent = text;
          row.append(span);
        }
        return row;
      }),
  );
  if (!bar)
    $("#footprint-levels").textContent = importedData
      ? "No trade feed was supplied for this CSV."
      : instrument.symbol === "NIFTY 50"
        ? "A cash index has no direct trade prints. Use an equity or a licensed futures feed for order flow."
        : "No trades in the visible range.";
}
function svgNode(type, attributes) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", type);
  for (const [key, value] of Object.entries(attributes))
    node.setAttribute(key, String(value));
  return node;
}
$("#flow-apply").onclick = () => {
  try {
    chart.setTradeData(tradeData, flowSettings());
    renderFlow();
    toast("Trade-level profile settings updated.");
  } catch (e) {
    toast(e.message);
  }
};
$("#profile-toggle").onclick = () => {
  flowVisible = !$("#profile-toggle").classList.contains("selected");
  chart.setVolumeProfileVisible(flowVisible);
  $("#profile-toggle").classList.toggle("selected", flowVisible);
  if (flowVisible) {
    showPanel("flow");
    toast(
      importedData
        ? "Volume profile needs individual trade data; this CSV contains OHLCV only."
        : "Profile uses the synthetic trades inside the visible source-bar range.",
    );
  }
};
chart.on("range", () => {
  if (researchPanel === "flow") scheduleResearch();
});
let optionLegs = [],
  lastPayoff = null;
function presetOptions(type) {
  const base =
      Math.round(
        (instrument.symbol === "NIFTY 50" ? 24800 : instrument.base) / 50,
      ) * 50 || 100,
    step = Math.max(1, Math.round((base * 0.02) / 10) * 10),
    premium = Math.max(1, Math.round(base * 0.015));
  const leg = (kind, side, strike, prem) => ({
    kind,
    side,
    strike,
    premium: prem,
    quantity: 1,
  });
  optionLegs =
    type === "strangle"
      ? [
          leg("put", "long", base - step, premium * 0.65),
          leg("call", "long", base + step, premium * 0.65),
        ]
      : type === "callspread"
        ? [
            leg("call", "long", base, premium),
            leg("call", "short", base + step, premium * 0.5),
          ]
        : type === "putspread"
          ? [
              leg("put", "long", base, premium),
              leg("put", "short", base - step, premium * 0.5),
            ]
          : type === "condor"
            ? [
                leg("put", "long", base - 2 * step, premium * 0.2),
                leg("put", "short", base - step, premium * 0.5),
                leg("call", "short", base + step, premium * 0.5),
                leg("call", "long", base + 2 * step, premium * 0.2),
              ]
            : [
                leg("put", "long", base, premium),
                leg("call", "long", base, premium),
              ];
  renderLegs();
  renderPayoff();
}
function renderLegs() {
  $("#option-legs").replaceChildren(
    ...optionLegs.map((leg, index) => {
      const row = document.createElement("div");
      row.className = "option-leg";
      for (const [key, values] of [
        ["side", ["long", "short"]],
        ["kind", ["call", "put"]],
      ]) {
        const select = document.createElement("select");
        select.setAttribute("aria-label", `Leg ${index + 1} ${key}`);
        for (const value of values) {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = value[0].toUpperCase() + value.slice(1);
          select.append(option);
        }
        select.value = leg[key];
        select.onchange = () => {
          leg[key] = select.value;
          renderPayoff();
        };
        row.append(select);
      }
      const remove = document.createElement("button");
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Remove leg ${index + 1}`);
      remove.disabled = optionLegs.length === 1;
      remove.onclick = () => {
        optionLegs.splice(index, 1);
        renderLegs();
        renderPayoff();
      };
      row.append(remove);
      for (const [key, label] of [
        ["strike", "Strike"],
        ["premium", "Premium"],
        ["quantity", "Units"],
      ]) {
        const wrapper = document.createElement("label");
        wrapper.textContent = label;
        const input = document.createElement("input");
        input.type = "number";
        input.min = key === "premium" ? "0" : "1";
        input.step = key === "quantity" ? "1" : ".01";
        input.value = leg[key];
        input.setAttribute("aria-label", `Leg ${index + 1} ${label}`);
        input.oninput = () => {
          leg[key] = Number(input.value);
          renderPayoff();
        };
        wrapper.append(input);
        row.append(wrapper);
      }
      return row;
    }),
  );
}
function renderPayoff() {
  try {
    const result = analyzePayoff(optionLegs);
    lastPayoff = result;
    const svg = $("#payoff-chart");
    svg.replaceChildren();
    const lo = Math.min(0, ...result.points.map((p) => p.profit)),
      hi = Math.max(0, ...result.points.map((p) => p.profit)),
      y = (v) => 135 - ((v - lo) / (hi - lo || 1)) * 115,
      x = (i) => 15 + (i / (result.points.length - 1)) * 270,
      zero = y(0);
    svg.append(
      svgNode("line", {
        x1: 15,
        y1: zero,
        x2: 285,
        y2: zero,
        stroke: "#65748e",
        "stroke-dasharray": "3 4",
      }),
    );
    const path = svgNode("path", {
      d: result.points
        .map((p, i) => `${i ? "L" : "M"} ${x(i)} ${y(p.profit)}`)
        .join(" "),
      stroke: "#8aaeff",
      "stroke-width": 2,
      fill: "none",
    });
    svg.append(path);
    for (const [label, xx, anchor] of [
      [fmt(result.points[0].spot, 0), 15, "start"],
      [fmt(result.points.at(-1).spot, 0), 285, "end"],
    ]) {
      const text = svgNode("text", {
        x: xx,
        y: 155,
        fill: "#8392aa",
        "font-size": 10,
        "text-anchor": anchor,
      });
      text.textContent = label;
      svg.append(text);
    }
    $("#option-metrics").replaceChildren(
      metric(
        "Net premium " + (result.netPremium >= 0 ? "paid" : "received"),
        fmt(Math.abs(result.netPremium), 2),
      ),
      metric(
        "Maximum loss",
        result.maxLoss === null ? "UNBOUNDED" : fmt(result.maxLoss, 2),
        result.maxLoss === null ? "down" : "",
      ),
      metric(
        "Maximum profit",
        result.maxProfit === null ? "Unbounded" : fmt(result.maxProfit, 2),
      ),
      metric(
        "Break-evens",
        result.breakEvens.map((x) => fmt(x, 2)).join(" / ") || "None",
      ),
    );
    $("#option-risk").classList.toggle("unbounded", result.maxLoss === null);
    $("#option-risk").textContent =
      result.maxLoss === null
        ? "UNBOUNDED LOSS: this position includes uncovered upside exposure. A short call can lose without a fixed limit. Margin and liquidation are not modeled."
        : "Theoretical expiry loss is bounded by the entered legs. Premiums and quantities are illustrative inputs; this is not a trade recommendation.";
  } catch (error) {
    lastPayoff = null;
    $("#option-risk").classList.add("unbounded");
    $("#option-risk").textContent = error.message;
    $("#option-metrics").replaceChildren();
    $("#payoff-chart").replaceChildren();
  }
}
$("#option-strategy").onchange = (e) => presetOptions(e.target.value);
$("#option-add").onclick = () => {
  if (optionLegs.length >= 12) {
    toast("At most 12 legs.");
    return;
  }
  optionLegs.push({ ...optionLegs.at(-1), side: "long" });
  renderLegs();
  renderPayoff();
};
$("#option-export").onclick = () => {
  if (lastPayoff)
    file(
      "malkari-expiry-payoff.csv",
      [
        "spot,profit",
        ...lastPayoff.points.map((p) => `${p.spot},${p.profit}`),
      ].join("\r\n"),
      "text/csv",
    );
};
seedFlow();
stack();
renderObjects();
renderLens();
presetOptions("straddle");
const performanceTimer = setInterval(() => {
  const stats = chart.getPerformance();
  $("#performance-readout").textContent =
    `${stats.lastRenderMs.toFixed(1)} ms last render · ${fmt(stats.visibleBars)} visible bars`;
}, 1200);
window.addEventListener("pagehide", () => {
  clearInterval(performanceTimer);
  clearTimeout(researchTimer);
  cancelAnimationFrame(lensFrame);
});
