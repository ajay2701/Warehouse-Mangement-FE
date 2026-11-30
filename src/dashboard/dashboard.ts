/**
 * Dashboard data from GET /api/dashboard/, checked (pure, unit-tested).
 *
 * Each history point is the warehouse at the END of that day, in the API's
 * time zone (`time_zone`); today's point is measured now, so it always equals
 * the live map. A pallet loaded and unloaded on the same day never counts.
 */

import { ApiError, BAD_RESPONSE } from "../api/client.ts";

export const DASHBOARD_PATH = "/api/dashboard/";

export interface DayPoint {
  /** The warehouse's local calendar date, "YYYY-MM-DD" (no time, no zone). */
  date: string;
  measured_at: string;
  capacity: number;
  occupied: number;
  free: number;
}

export interface StockRow {
  id: number;
  location: string;
  pallet_number: string;
  barcode: string;
  product_name: string;
  quantity: number;
  loaded_at: string;
  loaded_by: string | null;
}

export interface Dashboard {
  warehouse: { id: number; name: string };
  time_zone: string;
  generated_at: string;
  current: { capacity: number; occupied: number; free: number; occupancy_percent: number };
  history: DayPoint[];
  activity: { loads: number; unloads: number };
  pallets: StockRow[];
}

function bad(why: string): never {
  console.error(`Unexpected dashboard response: ${why}`);
  throw new ApiError("The server sent an unexpected response.", 200, BAD_RESPONSE);
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function parseDashboard(body: unknown): Dashboard {
  if (!isObject(body)) bad("not an object");
  const b = body as Record<string, unknown>;
  if (!isObject(b.warehouse) || typeof b.warehouse.name !== "string") bad("warehouse");
  if (typeof b.time_zone !== "string" || !b.time_zone) bad("time_zone");
  const c = b.current;
  if (!isObject(c) || !isCount(c.capacity) || !isCount(c.occupied) || !isCount(c.free) || typeof c.occupancy_percent !== "number") bad("current");
  if (!Array.isArray(b.history) || b.history.length === 0) bad("history");
  for (const p of b.history as unknown[]) {
    if (!isObject(p) || typeof p.date !== "string" || !DATE.test(p.date)) bad("history date");
    if (!isCount(p.capacity) || !isCount(p.occupied) || !isCount(p.free) || p.occupied + p.free !== p.capacity) {
      bad(`history ${String(p.date)}: occupied + free must equal capacity`);
    }
  }
  if (!isObject(b.activity) || !isCount(b.activity.loads) || !isCount(b.activity.unloads)) bad("activity");
  if (!Array.isArray(b.pallets)) bad("pallets");
  for (const r of b.pallets as unknown[]) {
    if (!isObject(r) || typeof r.location !== "string" || typeof r.pallet_number !== "string" || !isCount(r.quantity)) bad("pallet row");
  }
  return body as unknown as Dashboard;
}

/**
 * "Sat 28 Nov" for a "YYYY-MM-DD" date, the same in every browser time zone.
 * (new Date("2026-11-28") would mean UTC midnight, which shows as the 27th
 * anywhere west of UTC.)
 */
export function dayLabel(date: string, locale?: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

/** Rows for the chart and the table, oldest first; the last one is today. */
export function chartRows(history: DayPoint[], locale?: string) {
  return history.map((p, i) => ({
    day: i === history.length - 1 ? `Today (${dayLabel(p.date, locale)})` : dayLabel(p.date, locale),
    date: p.date,
    occupied: p.occupied,
    free: p.free,
    capacity: p.capacity,
  }));
}

/** Case-insensitive search over the columns people look things up by. */
export function filterStock(rows: StockRow[], query: string): StockRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((r) =>
    [r.location, r.pallet_number, r.barcode, r.product_name, r.loaded_by ?? ""].some((v) => v.toLowerCase().includes(q)),
  );
}
