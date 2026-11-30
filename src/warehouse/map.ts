/**
 * The warehouse map as the API sends it (GET /api/locations/), checked, and
 * laid out as a grid.
 *
 * The grid's size comes from the API (`warehouse.rows`, `warehouse.columns`),
 * never from the UI, so a bigger or smaller floor needs no UI change. Each
 * cell is placed by its own `row` and `column`. A position with no cell (a
 * location taken out of use) stays an empty gap instead of shifting the rest.
 *
 * Codes are column letter(s) + row number (A1 = row 1, column 1), like a
 * spreadsheet: row 1 at the top, column A on the left.
 */

import { ApiError, BAD_RESPONSE } from "../api/client.ts";

export const MAP_PATH = "/api/locations/";

export const CELL_STATES = ["transfer_point", "occupied", "free"] as const;
export type CellState = (typeof CELL_STATES)[number];

export interface CellPallet {
  id: number;
  pallet_number: string;
  barcode: string;
  product_name: string;
  quantity: number;
  loaded_at: string;
  loaded_by: string | null;
}

export interface MapCell {
  code: string;
  row: number;
  column: number;
  column_label: string;
  is_transfer_point: boolean;
  state: CellState;
  pallet: CellPallet | null;
}

export interface WarehouseMap {
  warehouse: { id: number; name: string; rows: number; columns: number };
  summary: { storage_total: number; occupied: number; free: number };
  cells: MapCell[];
}

function bad(why: string): never {
  // `why` is for developers (console); users see the plain message.
  console.error(`Unexpected map response: ${why}`);
  throw new ApiError("The server sent an unexpected response.", 200, BAD_RESPONSE);
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isPositiveInt = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1;
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

/** Checks the response, so a broken reply shows an error instead of a wrong map. */
export function parseMap(body: unknown): WarehouseMap {
  if (!isObject(body) || !isObject(body.warehouse) || !isObject(body.summary) || !Array.isArray(body.cells)) {
    bad("missing warehouse, summary or cells");
  }
  const { warehouse: w, summary: s } = body as { warehouse: Record<string, unknown>; summary: Record<string, unknown> };
  if (!isPositiveInt(w.id) || typeof w.name !== "string" || !isPositiveInt(w.rows) || !isPositiveInt(w.columns)) {
    bad("warehouse needs id, name, rows and columns");
  }
  if (!isCount(s.storage_total) || !isCount(s.occupied) || !isCount(s.free)) bad("summary needs whole-number counts");

  const rows = w.rows as number;
  const columns = w.columns as number;
  const seen = new Set<string>();
  const cells = (body.cells as unknown[]).map((c): MapCell => {
    if (!isObject(c) || typeof c.code !== "string" || !c.code || typeof c.column_label !== "string") bad("cell needs a code");
    const cell = c as Record<string, unknown>;
    if (!isPositiveInt(cell.row) || cell.row > rows || !isPositiveInt(cell.column) || cell.column > columns) {
      bad(`cell ${String(cell.code)} is outside the ${rows}×${columns} grid`);
    }
    const key = `${cell.row},${cell.column}`;
    if (seen.has(key)) bad(`two cells at row ${cell.row}, column ${cell.column}`);
    seen.add(key);
    if (!CELL_STATES.includes(cell.state as CellState)) bad(`cell ${String(cell.code)} has unknown state ${String(cell.state)}`);
    if (typeof cell.is_transfer_point !== "boolean") bad(`cell ${String(cell.code)} needs is_transfer_point`);
    const pallet = cell.pallet ?? null;
    if (cell.state === "occupied" && !isObject(pallet)) bad(`occupied cell ${String(cell.code)} has no pallet`);
    return cell as unknown as MapCell;
  });

  return { warehouse: w as WarehouseMap["warehouse"], summary: s as WarehouseMap["summary"], cells };
}

/** 1 → A, 26 → Z, 27 → AA, 703 → AAA. Same rule as the API (warehouse/labels.py). */
export function columnLabel(column: number): string {
  let n = column;
  let letters = "";
  while (n > 0) {
    const remainder = (n - 1) % 26; // no "zero" letter, so shift by one
    letters = String.fromCharCode(65 + remainder) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

export interface GridLayout {
  rows: number[];
  columns: { index: number; label: string }[];
  /** The cell at a position, or null for a gap. */
  at(row: number, column: number): MapCell | null;
}

export function layoutGrid(map: WarehouseMap): GridLayout {
  const byPosition = new Map(map.cells.map((c) => [`${c.row},${c.column}`, c]));
  const labelFromData = new Map(map.cells.map((c) => [c.column, c.column_label]));
  const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  return {
    rows: range(map.warehouse.rows),
    columns: range(map.warehouse.columns).map((index) => ({ index, label: labelFromData.get(index) ?? columnLabel(index) })),
    at: (row, column) => byPosition.get(`${row},${column}`) ?? null,
  };
}

/** What a cell says in words, so colour is never the only signal. */
export const STATE_TEXT: Record<CellState, string> = {
  transfer_point: "Transfer point",
  occupied: "Occupied",
  free: "Free",
};

/** Read aloud by screen readers, e.g. "B2, occupied, pallet DEMO-001". */
export function cellDescription(cell: MapCell): string {
  const parts = [cell.code, STATE_TEXT[cell.state].toLowerCase()];
  if (cell.pallet) parts.push(`pallet ${cell.pallet.pallet_number}`);
  return parts.join(", ");
}
