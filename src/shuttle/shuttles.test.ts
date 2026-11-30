import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";

import { ApiError } from "../api/client.ts";
import { batteryLevel, parseShuttles, statusColour } from "./shuttles.ts";

const SH = { id: 1, identifier: "SH-01", status: "IDLE", status_label: "Idle", battery_percent: 87, updated_at: "2026-11-29T10:00:00Z" };
const body = (shuttles: unknown[]) => ({ warehouse: { id: 1, name: "Main", rows: 5, columns: 5 }, shuttles });

beforeEach(() => mock.method(console, "error", () => {}));
afterEach(() => mock.restoreAll());

const badResponse = (e: unknown) => e instanceof ApiError && e.code === "bad_response";

describe("parseShuttles", () => {
  test("one shuttle, several, or none", () => {
    assert.deepEqual(parseShuttles(body([SH])).shuttles, [SH]);
    assert.equal(parseShuttles(body([SH, { ...SH, id: 2, identifier: "SH-02" }])).shuttles.length, 2);
    assert.deepEqual(parseShuttles(body([])).shuttles, []);
  });

  test("a status the UI doesn't know is kept (its label is shown)", () => {
    assert.equal(parseShuttles(body([{ ...SH, status: "MAINTENANCE", status_label: "Maintenance" }])).shuttles[0]!.status_label, "Maintenance");
  });

  test("battery edges 0 and 100 are fine", () => {
    for (const b of [0, 100]) assert.equal(parseShuttles(body([{ ...SH, battery_percent: b }])).shuttles[0]!.battery_percent, b);
  });

  test("broken responses are a readable error", () => {
    const variants: unknown[] = [
      null, {}, { warehouse: { id: 1, name: "M" } }, body([{ ...SH, battery_percent: 101 }]), body([{ ...SH, battery_percent: -1 }]),
      body([{ ...SH, battery_percent: 50.5 }]), body([{ ...SH, battery_percent: "87" }]), body([{ ...SH, identifier: "" }]),
      body([{ ...SH, status_label: "" }]), body([{ ...SH, updated_at: "soon" }]), body(["x"]),
    ];
    for (const v of variants) assert.throws(() => parseShuttles(v), badResponse, JSON.stringify(v));
  });
});

describe("statusColour", () => {
  test("known statuses have colours; unknown ones are neutral", () => {
    assert.equal(statusColour("ERROR"), "red");
    assert.equal(statusColour("IDLE"), "green");
    assert.equal(statusColour("MAINTENANCE"), "gray");
  });
});

describe("batteryLevel", () => {
  test("bands: under 20 low, under 50 medium, else good", () => {
    const cases: [number, string][] = [[0, "Low"], [19, "Low"], [20, "Medium"], [49, "Medium"], [50, "Good"], [100, "Good"]];
    for (const [p, word] of cases) assert.equal(batteryLevel(p).word, word, String(p));
  });
});
