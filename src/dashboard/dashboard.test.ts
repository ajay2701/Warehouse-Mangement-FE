import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { afterEach, beforeEach, describe, mock, test } from "node:test";

import { ApiError } from "../api/client.ts";
import { chartRows, dayLabel, filterStock, parseDashboard, type StockRow } from "./dashboard.ts";

const ROW: StockRow = {
  id: 1, location: "B1", pallet_number: "DEMO-001", barcode: "4006", product_name: "Steel bolts M8", quantity: 120,
  loaded_at: "2026-11-23T13:30:00Z", loaded_by: "demo_technician",
};
const point = (date: string, occupied: number) => ({ date, measured_at: `${date}T23:59:59Z`, capacity: 24, occupied, free: 24 - occupied });
const BODY = {
  warehouse: { id: 1, name: "Main", rows: 5, columns: 5 }, time_zone: "UTC", generated_at: "2026-11-29T12:00:00Z",
  current: { capacity: 24, occupied: 6, free: 18, occupancy_percent: 25 },
  history: [point("2026-11-28", 6), point("2026-11-29", 6)],
  activity: { loads: 10, unloads: 4 },
  pallets: [ROW],
};

beforeEach(() => mock.method(console, "error", () => {}));
afterEach(() => mock.restoreAll());
const badResponse = (e: unknown) => e instanceof ApiError && e.code === "bad_response";

describe("parseDashboard", () => {
  test("a normal response passes", () => {
    assert.deepEqual(parseDashboard(structuredClone(BODY)), BODY);
  });

  test("broken responses are a readable error", () => {
    const variants: [string, (b: any) => void][] = [
      ["no history", (b) => (b.history = [])],
      ["date with time", (b) => (b.history[0].date = "2026-11-28T00:00")],
      ["numbers don't add up", (b) => (b.history[0].free = 99)],
      ["negative count", (b) => (b.current.occupied = -1)],
      ["no time zone", (b) => delete b.time_zone],
      ["activity missing", (b) => delete b.activity],
      ["pallet row broken", (b) => (b.pallets[0].quantity = "lots")],
    ];
    for (const [name, breakIt] of variants) {
      const body = structuredClone(BODY) as any;
      breakIt(body);
      assert.throws(() => parseDashboard(body), badResponse, name);
    }
  });
});

describe("dates", () => {
  test("a calendar date is that date, with its weekday", () => {
    assert.equal(dayLabel("2026-11-28", "en-GB"), "Sat 28 Nov");
    assert.equal(dayLabel("2026-03-01", "en-GB"), "Sun 1 Mar");
  });

  test("the same day in a browser west of UTC (no shift to the 27th)", () => {
    const script = `import { dayLabel } from ${JSON.stringify(new URL("./dashboard.ts", import.meta.url).href)}; console.log(dayLabel("2026-11-28", "en-GB"));`;
    const out = execFileSync(process.execPath, ["--input-type=module", "-e", script], { env: { ...process.env, TZ: "America/New_York" } });
    assert.equal(out.toString().trim(), "Sat 28 Nov");
  });

  test("chart rows: oldest first, the last one is today", () => {
    const rows = chartRows(BODY.history, "en-GB");
    assert.deepEqual(rows.map((r) => r.day), ["Sat 28 Nov", "Today (Sun 29 Nov)"]);
    assert.deepEqual(rows[1], { day: "Today (Sun 29 Nov)", date: "2026-11-29", occupied: 6, free: 18, capacity: 24 });
  });
});

describe("filterStock", () => {
  const rows: StockRow[] = [ROW, { ...ROW, id: 2, location: "C2", pallet_number: "DEMO-007", product_name: "Stretch film", loaded_by: null }];
  test("searches location, pallet, barcode, product and who loaded it, any case", () => {
    assert.deepEqual(filterStock(rows, "stretch").map((r) => r.id), [2]);
    assert.deepEqual(filterStock(rows, " c2 ").map((r) => r.id), [2]);
    assert.deepEqual(filterStock(rows, "TECHNICIAN").map((r) => r.id), [1]);
    assert.deepEqual(filterStock(rows, "").map((r) => r.id), [1, 2]);
    assert.deepEqual(filterStock(rows, "nothing like this"), []);
  });
});
