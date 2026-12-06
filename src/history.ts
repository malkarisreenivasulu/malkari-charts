import type { Candle, ChartMarker } from "./types.js";
import { validateBars } from "./data.js";
const numeric = (v: unknown): number => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (
    typeof v === "string" &&
    /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim())
  )
    return Number(v);
  throw new TypeError("Expected finite numeric history fields");
};
function timestamp(raw: unknown): number {
  if (typeof raw === "number") return raw;
  if (
    typeof raw !== "string" ||
    !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      raw,
    )
  )
    throw new TypeError("History dates require an explicit timezone offset");
  const ts = Date.parse(raw.replace(" ", "T")) / 1000;
  if (!Number.isSafeInteger(ts))
    throw new TypeError("Invalid history timestamp");
  return ts;
}
/** Accepts official REST candle arrays or normalized SDK dictionaries; never a credential object. */
export function normalizeKiteHistory(raw: unknown): Candle[] {
  let rows = raw;
  if (raw && typeof raw === "object" && !Array.isArray(raw))
    rows = (raw as any).data?.candles ?? (raw as any).candles;
  if (!Array.isArray(rows) || rows.length > 100000)
    throw new TypeError("Expected at most 100000 Kite candles");
  return validateBars(
    rows.map((r: any) =>
      Array.isArray(r)
        ? {
            time: timestamp(r[0]),
            open: numeric(r[1]),
            high: numeric(r[2]),
            low: numeric(r[3]),
            close: numeric(r[4]),
            ...(r[5] === undefined ? {} : { volume: numeric(r[5]) }),
          }
        : {
            time: timestamp(r.date ?? r.time),
            open: numeric(r.open),
            high: numeric(r.high),
            low: numeric(r.low),
            close: numeric(r.close),
            ...(r.volume === undefined ? {} : { volume: numeric(r.volume) }),
          },
    ),
  );
}
/** XTS dataReponse pipe-delimited candles; time is UTC epoch seconds, never guessed local epoch. */
export function normalizeXtsHistory(raw: unknown): Candle[] {
  const text =
    typeof raw === "string"
      ? raw
      : ((raw as any)?.result?.dataReponse ??
        (raw as any)?.result?.dataResponse);
  if (typeof text !== "string" || text.length > 20000000)
    throw new TypeError("Expected bounded XTS dataReponse text");
  if (!text.trim()) return [];
  const rows = text.trim().replace(/,+$/, "").split(",");
  if (rows.length > 100000) throw new RangeError("Too many XTS candles");
  return validateBars(
    rows.map((row) => {
      const fields = row.split("|");
      if (fields.length < 6 || fields.length > 8)
        throw new TypeError("Malformed XTS OHLC record");
      const a = fields.map(numeric);
      return {
        time: a[0],
        open: a[1],
        high: a[2],
        low: a[3],
        close: a[4],
        volume: a[5],
      };
    }),
  );
}
export function validateMarkers(input: readonly ChartMarker[]): ChartMarker[] {
  if (!Array.isArray(input) || input.length > 1000)
    throw new RangeError("At most 1000 chart markers");
  const ids = new Set<string>();
  return input
    .map((m) => {
      if (
        !m ||
        typeof m.id !== "string" ||
        !m.id.trim() ||
        m.id.length > 80 ||
        ids.has(m.id) ||
        !Number.isSafeInteger(m.time) ||
        m.time < 0 ||
        m.time > 8.64e12 ||
        !["above", "below"].includes(m.position) ||
        typeof m.text !== "string" ||
        !m.text.trim() ||
        m.text.length > 40 ||
        (m.color !== undefined && typeof m.color !== "string")
      )
        throw new TypeError("Invalid chart marker");
      ids.add(m.id);
      return {
        id: m.id,
        time: m.time,
        position: m.position,
        text: m.text,
        ...(m.color === undefined ? {} : { color: m.color }),
      };
    })
    .sort((a, b) => a.time - b.time);
}
