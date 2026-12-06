import type { Candle } from "./types.js";
import { validateBars } from "./data.js";
export interface SessionCalendar {
  name: string;
  utcOffsetMinutes: number;
  openMinute: number;
  closeMinute: number;
  weekdays: readonly number[];
  closedDates?: readonly string[];
  overrides?: Readonly<
    Record<string, { openMinute: number; closeMinute: number } | null>
  >;
}
/** Regular-hours template, not an exchange holiday/special-session service. */
export const NSE_REGULAR_SESSION: SessionCalendar = {
  name: "NSE regular cash session",
  utcOffsetMinutes: 330,
  openMinute: 555,
  closeMinute: 930,
  weekdays: [1, 2, 3, 4, 5],
};
export interface SessionBounds {
  date: string;
  open: number;
  close: number;
}
function validateCalendar(c: SessionCalendar) {
  if (
    !c ||
    !Number.isInteger(c.utcOffsetMinutes) ||
    Math.abs(c.utcOffsetMinutes) > 840 ||
    !Array.isArray(c.weekdays) ||
    !c.weekdays.length ||
    c.weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
  )
    throw new RangeError("Invalid fixed-offset calendar");
  for (const s of [
    { openMinute: c.openMinute, closeMinute: c.closeMinute },
    ...Object.values(c.overrides ?? {}).filter((x) => x !== null),
  ])
    if (
      !Number.isInteger(s.openMinute) ||
      !Number.isInteger(s.closeMinute) ||
      s.openMinute < 0 ||
      s.closeMinute > 1440 ||
      s.closeMinute <= s.openMinute
    )
      throw new RangeError("Session must open and close within one local day");
  for (const d of [...(c.closedDates ?? []), ...Object.keys(c.overrides ?? {})])
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(d) ||
      new Date(d + "T00:00:00Z").toISOString().slice(0, 10) !== d
    )
      throw new RangeError("Invalid calendar date");
}
export function sessionAt(
  time: number,
  calendar: SessionCalendar = NSE_REGULAR_SESSION,
): SessionBounds | null {
  validateCalendar(calendar);
  if (!Number.isFinite(time) || time < 0 || time > 8.64e12 - 86400)
    throw new RangeError("Invalid UTC seconds");
  const shifted = new Date((time + calendar.utcOffsetMinutes * 60) * 1000),
    date = shifted.toISOString().slice(0, 10),
    override = calendar.overrides?.[date];
  if (override === null) return null;
  if (
    override === undefined &&
    (!calendar.weekdays.includes(shifted.getUTCDay()) ||
      calendar.closedDates?.includes(date))
  )
    return null;
  const window = override ?? calendar,
    midnight =
      Date.parse(date + "T00:00:00Z") / 1000 - calendar.utcOffsetMinutes * 60;
  return {
    date,
    open: midnight + window.openMinute * 60,
    close: midnight + window.closeMinute * 60,
  };
}
export function nextSessionTime(
  time: number,
  intervalSeconds: number,
  calendar: SessionCalendar = NSE_REGULAR_SESSION,
): number {
  if (
    !Number.isInteger(intervalSeconds) ||
    intervalSeconds < 1 ||
    intervalSeconds > 86400
  )
    throw new RangeError("Interval must be 1–86400 seconds");
  let candidate = time + intervalSeconds;
  for (let i = 0; i < 370; i++) {
    const session = sessionAt(candidate, calendar);
    if (session && candidate < session.open) return session.open;
    if (session && candidate >= session.open && candidate < session.close)
      return candidate;
    const localDay = Math.floor(
      (candidate + calendar.utcOffsetMinutes * 60) / 86400,
    );
    candidate = (localDay + 1) * 86400 - calendar.utcOffsetMinutes * 60;
  }
  throw new RangeError("No session found within 370 days");
}
export function aggregateSessionBars(
  input: readonly Candle[],
  sourceSeconds: number,
  targetSeconds: number,
  calendar: SessionCalendar = NSE_REGULAR_SESSION,
): Candle[] {
  const bars = validateBars(input);
  if (
    !Number.isInteger(sourceSeconds) ||
    sourceSeconds < 1 ||
    !Number.isInteger(targetSeconds) ||
    targetSeconds < sourceSeconds ||
    targetSeconds > 86400 ||
    targetSeconds % sourceSeconds
  )
    throw new RangeError("Target interval must be an integer source multiple");
  validateCalendar(calendar);
  const groups = new Map<number, { session: SessionBounds; bars: Candle[] }>();
  for (const b of bars) {
    const s = sessionAt(b.time, calendar);
    if (!s || b.time < s.open || b.time >= s.close) continue;
    const time =
      s.open + Math.floor((b.time - s.open) / targetSeconds) * targetSeconds;
    const g = groups.get(time) ?? { session: s, bars: [] };
    g.bars.push(b);
    groups.set(time, g);
  }
  const out: Candle[] = [];
  for (const [time, g] of groups) {
    const expected = targetSeconds / sourceSeconds;
    if (
      time + targetSeconds > g.session.close ||
      g.bars.length !== expected ||
      g.bars.some((b, i) => b.time !== time + i * sourceSeconds)
    )
      continue;
    const a = g.bars;
    out.push({
      time,
      open: a[0].open,
      high: Math.max(...a.map((b) => b.high)),
      low: Math.min(...a.map((b) => b.low)),
      close: a.at(-1)!.close,
      ...(a.every((b) => b.volume !== undefined)
        ? { volume: a.reduce((s, b) => s + b.volume!, 0) }
        : {}),
    });
  }
  return out;
}
export interface DataQuality {
  bars: number;
  first: number | null;
  last: number | null;
  missingVolume: number;
  outOfSession: number;
  misaligned: number;
  missingSlots: number;
  issues: { code: string; time: number | null; detail: string }[];
}
/** Descriptive checks; missing slots can also be legitimate no-trade intervals. */
export function auditBars(
  input: readonly Candle[],
  intervalSeconds: number,
  calendar?: SessionCalendar,
): DataQuality {
  const bars = validateBars(input);
  if (
    !Number.isInteger(intervalSeconds) ||
    intervalSeconds < 1 ||
    intervalSeconds > 86400
  )
    throw new RangeError("Invalid audit interval");
  if (calendar) validateCalendar(calendar);
  const report: DataQuality = {
    bars: bars.length,
    first: bars[0]?.time ?? null,
    last: bars.at(-1)?.time ?? null,
    missingVolume: 0,
    outOfSession: 0,
    misaligned: 0,
    missingSlots: 0,
    issues: [],
  };
  const add = (code: string, time: number | null, detail: string) => {
    if (report.issues.length < 100) report.issues.push({ code, time, detail });
  };
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i],
      s =
        calendar && intervalSeconds < 86400
          ? sessionAt(b.time, calendar)
          : null,
      prev = bars[i - 1],
      ps =
        prev && calendar && intervalSeconds < 86400
          ? sessionAt(prev.time, calendar)
          : null;
    if (b.volume === undefined) report.missingVolume++;
    if (
      calendar &&
      intervalSeconds < 86400 &&
      (!s || b.time < s.open || b.time >= s.close)
    ) {
      report.outOfSession++;
      add("out-of-session", b.time, "Outside the supplied session schedule.");
      continue;
    }
    const anchor = s?.open ?? 0;
    if (intervalSeconds < 86400 && (b.time - anchor) % intervalSeconds !== 0) {
      report.misaligned++;
      add(
        "misaligned",
        b.time,
        "Bar start is not aligned to the supplied interval/session open.",
      );
    }
    if (
      intervalSeconds < 86400 &&
      prev &&
      (!calendar ||
        (ps &&
          s &&
          ps.date === s.date &&
          prev.time >= ps.open &&
          prev.time < ps.close))
    ) {
      const missing = Math.max(
        0,
        Math.ceil((b.time - prev.time) / intervalSeconds) - 1,
      );
      if (missing) {
        report.missingSlots += missing;
        add(
          "missing-slots",
          b.time,
          missing +
            " expected interval slots are absent; absence does not prove feed loss.",
        );
      }
    }
  }
  if (report.missingVolume)
    add(
      "missing-volume",
      null,
      report.missingVolume + " bars have no supplied volume.",
    );
  if (!bars.length) add("empty", null, "No candles available.");
  return report;
}
