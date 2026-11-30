/**
 * What the details panel shows for the selected cell, worked out from the
 * latest map (which is polled), so the panel stays current on its own.
 *
 * `seen` is the pallet that was in the cell when the user opened it. If the
 * map later shows that pallet gone (another session unloaded it) or a
 * different one in its place, the panel says so instead of silently showing
 * something else: someone reading the details must know they changed.
 */

import type { CellPallet, MapCell, WarehouseMap } from "./map.ts";

export type Selection =
  | { kind: "missing"; code: string }
  | { kind: "transfer_point"; cell: MapCell }
  | { kind: "free"; cell: MapCell; unloaded: CellPallet | null }
  | { kind: "occupied"; cell: MapCell; pallet: CellPallet; replaced: CellPallet | null };

/** Codes are compared like the API does: spaces ignored, any case. */
export function normaliseCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function findCell(map: WarehouseMap, code: string): MapCell | null {
  const wanted = normaliseCode(code);
  return map.cells.find((c) => c.code === wanted) ?? null;
}

export function describeSelection(map: WarehouseMap, code: string, seen: CellPallet | null): Selection {
  const cell = findCell(map, code);
  if (!cell) return { kind: "missing", code: normaliseCode(code) };
  if (cell.state === "transfer_point") return { kind: "transfer_point", cell };
  if (cell.state === "free" || !cell.pallet) return { kind: "free", cell, unloaded: seen };
  const replaced = seen && seen.id !== cell.pallet.id ? seen : null;
  return { kind: "occupied", cell, pallet: cell.pallet, replaced };
}
