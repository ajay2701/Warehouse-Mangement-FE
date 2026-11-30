import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { CellPallet, MapCell, WarehouseMap } from "./map.ts";
import { describeSelection, findCell, normaliseCode } from "./selection.ts";

const pallet = (id: number, number = `P-${id}`): CellPallet => ({
  id, pallet_number: number, barcode: `B${id}`, product_name: "Bolts", quantity: 2,
  loaded_at: "2026-11-29T09:00:00Z", loaded_by: "demo_technician",
});

function mapWith(b1: CellPallet | null): WarehouseMap {
  const cells: MapCell[] = [
    { code: "A1", row: 1, column: 1, column_label: "A", is_transfer_point: true, state: "transfer_point", pallet: null },
    { code: "B1", row: 1, column: 2, column_label: "B", is_transfer_point: false, state: b1 ? "occupied" : "free", pallet: b1 },
  ];
  return { warehouse: { id: 1, name: "Main", rows: 1, columns: 2 }, summary: { storage_total: 1, occupied: b1 ? 1 : 0, free: b1 ? 0 : 1 }, cells };
}

describe("finding the cell", () => {
  test("codes match like the API: any case, spaces ignored", () => {
    assert.equal(normaliseCode(" b1 "), "B1");
    assert.equal(findCell(mapWith(null), "b1")!.code, "B1");
    assert.equal(findCell(mapWith(null), "Z9"), null);
  });
});

describe("describeSelection", () => {
  test("occupied: its pallet, nothing changed", () => {
    const s = describeSelection(mapWith(pallet(7)), "B1", pallet(7));
    assert.equal(s.kind, "occupied");
    assert.ok(s.kind === "occupied" && s.pallet.id === 7 && s.replaced === null);
  });

  test("opened from a link (nothing seen yet): no change reported", () => {
    const s = describeSelection(mapWith(pallet(7)), "B1", null);
    assert.ok(s.kind === "occupied" && s.replaced === null);
  });

  test("another session unloaded it: free, and says which pallet left", () => {
    const s = describeSelection(mapWith(null), "B1", pallet(7, "DEMO-7"));
    assert.ok(s.kind === "free" && s.unloaded?.pallet_number === "DEMO-7");
  });

  test("unloaded and a different pallet loaded: the new one, and says it was replaced", () => {
    const s = describeSelection(mapWith(pallet(8)), "B1", pallet(7, "DEMO-7"));
    assert.ok(s.kind === "occupied" && s.pallet.id === 8 && s.replaced?.pallet_number === "DEMO-7");
  });

  test("free from the start: nothing unloaded", () => {
    const s = describeSelection(mapWith(null), "B1", null);
    assert.ok(s.kind === "free" && s.unloaded === null);
  });

  test("A1 is the transfer point", () => {
    assert.equal(describeSelection(mapWith(null), "a1", null).kind, "transfer_point");
  });

  test("a code not on the map (bad link, or the location was taken out of use)", () => {
    assert.deepEqual(describeSelection(mapWith(null), " z99", null), { kind: "missing", code: "Z99" });
  });
});
