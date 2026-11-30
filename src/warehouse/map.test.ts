import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";

import { ApiError } from "../api/client.ts";
import { cellDescription, columnLabel, layoutGrid, parseMap, type MapCell, type WarehouseMap } from "./map.ts";

const PALLET = {
  id: 7, pallet_number: "DEMO-001", barcode: "4006381333931", product_name: "Bolts",
  quantity: 3, loaded_at: "2026-11-29T09:00:00Z", loaded_by: "demo_technician",
};

function cell(row: number, column: number, state: MapCell["state"] = "free"): MapCell {
  const code = `${columnLabel(column)}${row}`;
  return {
    code, row, column, column_label: columnLabel(column), is_transfer_point: state === "transfer_point",
    state, pallet: state === "occupied" ? { ...PALLET, pallet_number: `P-${code}` } : null,
  };
}

/** A full rows×columns floor with A1 as transfer point, like the API sends. */
function floor(rows: number, columns: number, occupied: string[] = []): WarehouseMap {
  const cells: MapCell[] = [];
  for (let r = 1; r <= rows; r += 1) {
    for (let c = 1; c <= columns; c += 1) {
      const code = `${columnLabel(c)}${r}`;
      cells.push(cell(r, c, code === "A1" ? "transfer_point" : occupied.includes(code) ? "occupied" : "free"));
    }
  }
  const storage = rows * columns - 1;
  return {
    warehouse: { id: 1, name: "Main", rows, columns },
    summary: { storage_total: storage, occupied: occupied.length, free: storage - occupied.length },
    cells,
  };
}

// parseMap logs the reason for developers; keep test output clean.
beforeEach(() => mock.method(console, "error", () => {}));
afterEach(() => mock.restoreAll());

const badResponse = (e: unknown) => e instanceof ApiError && e.code === "bad_response";

describe("columnLabel (same rule as the API)", () => {
  test("letters like a spreadsheet", () => {
    const cases: [number, string][] = [[1, "A"], [5, "E"], [26, "Z"], [27, "AA"], [52, "AZ"], [53, "BA"], [702, "ZZ"], [703, "AAA"]];
    for (const [n, label] of cases) assert.equal(columnLabel(n), label, String(n));
  });
});

describe("layoutGrid: size comes from the data", () => {
  test("5×5: 25 positions, every one filled, A1 at top left", () => {
    const grid = layoutGrid(floor(5, 5, ["B2"]));
    assert.deepEqual(grid.rows, [1, 2, 3, 4, 5]);
    assert.deepEqual(grid.columns.map((c) => c.label), ["A", "B", "C", "D", "E"]);
    assert.equal(grid.at(1, 1)!.state, "transfer_point");
    assert.equal(grid.at(2, 2)!.code, "B2");
    assert.equal(grid.at(2, 2)!.state, "occupied");
  });

  test("other sizes need no UI change: 1×1, 3×7, 2×30", () => {
    for (const [rows, columns] of [[1, 1], [3, 7], [2, 30]] as const) {
      const grid = layoutGrid(floor(rows, columns));
      assert.equal(grid.rows.length * grid.columns.length, rows * columns);
      const placed = grid.rows.flatMap((r) => grid.columns.map((c) => grid.at(r, c.index))).filter(Boolean);
      assert.equal(placed.length, rows * columns, `${rows}×${columns}`);
    }
    assert.equal(layoutGrid(floor(2, 30)).columns.at(-1)!.label, "AD");
  });

  test("a missing cell is a gap; the others keep their places", () => {
    const map = floor(3, 3);
    map.cells = map.cells.filter((c) => c.code !== "B2");
    const grid = layoutGrid(map);
    assert.equal(grid.at(2, 2), null);
    assert.equal(grid.at(2, 3)!.code, "C2");
  });

  test("cells in any order land in the right place", () => {
    const map = floor(2, 2);
    map.cells.reverse();
    assert.equal(layoutGrid(map).at(1, 2)!.code, "B1");
  });

  test("a column with no cells still gets its letter", () => {
    const map = floor(2, 3);
    map.cells = map.cells.filter((c) => c.column !== 3);
    assert.equal(layoutGrid(map).columns[2]!.label, "C");
  });
});

describe("parseMap", () => {
  test("a normal response passes through", () => {
    const map = floor(5, 5, ["B2", "C3"]);
    assert.deepEqual(parseMap(structuredClone(map)), map);
  });

  test("broken responses are a readable error, not a wrong map", () => {
    const variants: [string, (m: any) => void][] = [
      ["no cells", (m) => delete m.cells],
      ["rows zero", (m) => (m.warehouse.rows = 0)],
      ["columns text", (m) => (m.warehouse.columns = "5")],
      ["summary missing", (m) => delete m.summary],
      ["cell outside the grid", (m) => (m.cells[0].row = 6)],
      ["two cells in one place", (m) => (m.cells[1].column = 1)],
      ["unknown state", (m) => (m.cells[1].state = "reserved")],
      ["occupied without pallet", (m) => ((m.cells[1].state = "occupied"), (m.cells[1].pallet = null))],
      ["no code", (m) => (m.cells[2].code = "")],
    ];
    for (const [name, breakIt] of variants) {
      const map = structuredClone(floor(5, 5)) as any;
      breakIt(map);
      assert.throws(() => parseMap(map), badResponse, name);
    }
    assert.throws(() => parseMap(null), badResponse);
    assert.throws(() => parseMap([]), badResponse);
  });
});

describe("cellDescription (not colour alone)", () => {
  test("says the state in words, and the pallet", () => {
    assert.equal(cellDescription(cell(2, 2, "occupied")), "B2, occupied, pallet P-B2");
    assert.equal(cellDescription(cell(3, 1)), "A3, free");
    assert.equal(cellDescription(cell(1, 1, "transfer_point")), "A1, transfer point");
  });
});
