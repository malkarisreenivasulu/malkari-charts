import { generate, demoCalendar } from "./data.js";
const {
  createChart,
  connectFeed,
  disconnectFeed,
  getFeedState,
  auditBars,
  aggregateSessionBars,
} = MalkariCharts;
const $ = (s) => document.querySelector(s),
  bases = { RELIANCE: 2940, HDFCBANK: 1740, INFY: 1500, TCS: 3400, SBIN: 780 },
  seconds = { "5minute": 300, "15minute": 900, "60minute": 3600, day: 86400 };
const date = (t) =>
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
      hour12: false,
    }).format(t * 1000),
  fmt = (n) =>
    n === undefined
      ? "—"
      : n.toLocaleString("en-IN", { maximumFractionDigits: 3 });
const chart = createChart("#lab-chart", {
  instrument: "RELIANCE · NSE",
  timezone: "Asia/Kolkata",
  priceOnlyAutoScale: true,
  onError: (m) => ($("#lab-error").textContent = m),
});
chart.addStudy({ id: "ema20", type: "ema", period: 20 });
chart.addStudy({ id: "rsi14", type: "rsi", period: 14 });
let all = [],
  fixture = [],
  source = "demo",
  interval = 300,
  pending = false,
  aggregate = false,
  markerData = [],
  loading = 0;
function sync() {
  const data = chart.getData(),
    quality = auditBars(data, interval, demoCalendar);
  $("#lab-count").textContent =
    data.length.toLocaleString("en-IN") +
    " / " +
    all.length.toLocaleString("en-IN");
  $("#lab-asof").textContent = data.length
    ? date(data.at(-1).time)
    : "No candles";
  $("#lab-quality").replaceChildren();
  const title = document.createElement("strong");
  title.textContent =
    "Data checks · " +
    (aggregate ? "session-anchored aggregate" : "source candles");
  $("#lab-quality").append(title, document.createElement("br"));
  const detail = document.createElement("span");
  detail.textContent = `${quality.missingVolume} missing-volume bars · ${quality.outOfSession} outside supplied session · ${quality.misaligned} misaligned starts · ${quality.missingSlots} absent intraday slots. Overnight closures are not counted as missing intraday bars. Daily labels are checked for ordering/volume, not intraday alignment.`;
  $("#lab-quality").append(detail);
  $("#lab-table").replaceChildren(
    ...data
      .slice(-50)
      .reverse()
      .map((b) => {
        const row = document.createElement("tr");
        for (const v of [
          date(b.time),
          fmt(b.open),
          fmt(b.high),
          fmt(b.low),
          fmt(b.close),
          fmt(b.volume),
        ]) {
          const cell = document.createElement("td");
          cell.textContent = v;
          row.append(cell);
        }
        return row;
      }),
  );
  $("#lab-markers").disabled = source !== "demo";
}
function schedule() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    sync();
  });
}
chart.on("data", schedule);
chart.on("replay", schedule);
function markers() {
  chart.setMarkers(
    source === "demo" && $("#lab-markers").checked ? markerData : [],
  );
}
async function load() {
  const gen = ++loading;
  $("#lab-error").textContent = "";
  source = $("#lab-provider").value;
  const provider = source,
    requestedInterval = $("#lab-interval").value,
    localFixture = generate(
      bases[$("#lab-symbol").value],
      seconds[$("#lab-interval").value],
      500,
      23,
    );
  interval = seconds[$("#lab-interval").value];
  aggregate = false;
  const symbol = $("#lab-symbol").value;
  fixture = localFixture;
  markerData = [
    {
      id: "fixture-a",
      time: fixture[190].time,
      position: "above",
      text: "Illustrative event",
    },
    {
      id: "fixture-b",
      time: fixture[380].time,
      position: "below",
      text: "Review checkpoint",
    },
  ];
  const feed = {
    history: async ({ signal }) => {
      if (provider === "demo") return localFixture.slice(150);
      const query = new URLSearchParams({
        provider,
        symbol,
        interval: requestedInterval,
      });
      for (const [id, key] of [
        ["lab-from", "from"],
        ["lab-to", "to"],
        ["lab-instrument", "instrument"],
      ])
        if ($("#" + id).value) query.set(key, $("#" + id).value);
      const r = await fetch("api/history?" + query, { signal });
      if (!r.ok)
        throw Error(
          "Local history unavailable. Start scripts/history_server.py and check provider configuration.",
        );
      const body = await r.json();
      if (
        !Array.isArray(body.bars) ||
        body.synthetic !== false ||
        body.symbol !== symbol
      )
        throw Error("Invalid local history response");
      return body.bars;
    },
  };
  try {
    await connectFeed(
      chart,
      feed,
      { symbol: symbol + " · NSE", interval: $("#lab-interval").value },
      {
        historyTimeoutMs: 20000,
        onState: (s) => {
          $("#lab-phase").textContent =
            s.phase.toUpperCase() + (s.error ? " · " + s.error : "");
        },
      },
    );
    if (gen !== loading) return;
    all = chart.getData();
    chart.clearTradeData();
    markers();
    $("#source-badge").textContent =
      source === "demo"
        ? "SYNTHETIC NSE FIXTURE"
        : source.toUpperCase() + " · PRIVATE HISTORICAL OHLCV";
    $("#lab-kind").textContent =
      source === "demo" ? "Synthetic fixture" : "Historical · verify date";
    $("#lab-backfill").disabled = source !== "demo";
    $("#lab-action-note").textContent =
      source === "demo"
        ? "Fixture event labels are illustrative. Candles skip weekends and supplied holiday dates."
        : "No flow/depth/event markers were inferred from historical candles. Source dates are shown explicitly.";
    chart.resetView();
    sync();
  } catch (e) {
    if (gen === loading) {
      all = [];
      $("#lab-error").textContent = e.message;
      $("#source-badge").textContent = "HISTORY UNAVAILABLE";
      sync();
    }
  }
}
$("#lab-load").onclick = load;
$("#lab-aggregate").onclick = () => {
  if (interval !== 300 || aggregate) {
    $("#lab-error").textContent =
      "Load a 5-minute source first. Aggregation includes complete 09:15-anchored groups only.";
    return;
  }
  disconnectFeed(chart);
  chart.stopReplay();
  const bars = aggregateSessionBars(all, 300, 900, demoCalendar);
  chart.setData(bars);
  all = bars;
  interval = 900;
  aggregate = true;
  sync();
};
$("#lab-backfill").onclick = () => {
  if (source !== "demo" || aggregate) return;
  const before = chart.getVisibleRange(),
    result = chart.prependData(fixture.slice(0, 150));
  all = chart.getData();
  $("#lab-action-note").textContent =
    `Prepended ${result.added} older bars without resetting the visible time window. Dropped ${result.evicted} older candidates due to capacity.`;
  sync();
};
$("#lab-replay").onclick = () => {
  if (!chart.getData().length) return;
  disconnectFeed(chart);
  chart.startReplay(Math.min(30, all.length));
  sync();
};
$("#lab-step").onclick = () => {
  try {
    chart.stepReplay(10);
    sync();
  } catch {
    $("#lab-error").textContent = "Start replay before revealing more bars.";
  }
};
$("#lab-stop").onclick = () => {
  chart.stopReplay();
  sync();
};
$("#lab-markers").onchange = markers;
$("#lab-export").onclick = () => {
  const url = URL.createObjectURL(
      new Blob([chart.exportCSV()], { type: "text/csv" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = "malkari-nse-revealed-history.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
window.addEventListener("pagehide", () => chart.destroy(), { once: true });
window.integrationLab = {
  chart,
  load,
  get source() {
    return source;
  },
  get history() {
    return all.map((b) => ({ ...b }));
  },
  get state() {
    return getFeedState(chart);
  },
};
load();
