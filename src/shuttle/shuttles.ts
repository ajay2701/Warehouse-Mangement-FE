/**
 * Shuttle data from GET /api/shuttles/, checked (pure, unit-tested).
 *
 * The status is shown with the API's own label (`status_label`), so a status
 * added on the API later still reads correctly here; it just gets a neutral
 * colour until the UI gives it one.
 */

import { ApiError, BAD_RESPONSE } from "../api/client.ts";

export const SHUTTLES_PATH = "/api/shuttles/";

export interface Shuttle {
  id: number;
  identifier: string;
  status: string;
  status_label: string;
  battery_percent: number;
  updated_at: string;
}

export interface ShuttleList {
  warehouse: { id: number; name: string };
  shuttles: Shuttle[];
}

function bad(why: string): never {
  console.error(`Unexpected shuttle response: ${why}`);
  throw new ApiError("The server sent an unexpected response.", 200, BAD_RESPONSE);
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function parseShuttles(body: unknown): ShuttleList {
  if (!isObject(body) || !isObject(body.warehouse) || !Array.isArray(body.shuttles)) bad("missing warehouse or shuttles");
  const w = (body as { warehouse: Record<string, unknown> }).warehouse;
  if (typeof w.id !== "number" || typeof w.name !== "string") bad("warehouse needs id and name");
  const shuttles = ((body as { shuttles: unknown[] }).shuttles).map((s): Shuttle => {
    if (!isObject(s) || typeof s.id !== "number" || typeof s.identifier !== "string" || !s.identifier) bad("shuttle needs id and identifier");
    if (typeof s.status !== "string" || typeof s.status_label !== "string" || !s.status_label) bad(`shuttle ${String(s.identifier)} needs a status`);
    const battery = s.battery_percent;
    if (!Number.isInteger(battery) || (battery as number) < 0 || (battery as number) > 100) {
      bad(`shuttle ${String(s.identifier)} battery ${String(battery)} is not 0–100`);
    }
    if (typeof s.updated_at !== "string" || Number.isNaN(Date.parse(s.updated_at))) bad(`shuttle ${String(s.identifier)} needs updated_at`);
    return s as unknown as Shuttle;
  });
  return { warehouse: { id: w.id as number, name: w.name as string }, shuttles };
}

/** Colour for a status; unknown statuses are neutral grey. */
const STATUS_COLOUR: Record<string, string> = {
  IDLE: "green",
  BUSY: "blue",
  CHARGING: "yellow",
  OFFLINE: "gray",
  ERROR: "red",
};

export function statusColour(status: string): string {
  return STATUS_COLOUR[status] ?? "gray";
}

/**
 * Battery bands for colour and wording. A display choice only (the brief sets
 * no thresholds): under 20 % is low, under 50 % medium.
 */
export const LOW_BATTERY = 20;
export const MEDIUM_BATTERY = 50;

export function batteryLevel(percent: number): { colour: string; word: string } {
  if (percent < LOW_BATTERY) return { colour: "red", word: "Low" };
  if (percent < MEDIUM_BATTERY) return { colour: "orange", word: "Medium" };
  return { colour: "green", word: "Good" };
}
