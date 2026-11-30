import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { ApiError } from "../api/client.ts";
import type { MapCell, WarehouseMap } from "./map.ts";
import { EMPTY_LOAD_FORM, freeLocations, placeApiError, toLoadRequest, validateLoadForm, type LoadForm } from "./stock.ts";

function map(states: Record<string, MapCell["state"]>): WarehouseMap {
  const cells = Object.entries(states).map(([code, state], i): MapCell => ({
    code, row: 1, column: i + 1, column_label: code[0]!, is_transfer_point: state === "transfer_point", state,
    pallet: state === "occupied" ? { id: i, pallet_number: `P${i}`, barcode: `B${i}`, product_name: "x", quantity: 1, loaded_at: "2026-11-29T10:00:00Z", loaded_by: null } : null,
  }));
  return { warehouse: { id: 1, name: "Main", rows: 1, columns: cells.length }, summary: { storage_total: 0, occupied: 0, free: 0 }, cells };
}

const MAP = map({ A1: "transfer_point", B1: "occupied", C1: "free", D1: "free" });
const GOOD: LoadForm = { pallet_number: "P-9", barcode: "123", product_name: "Bolts", quantity: "5", location: "C1" };

describe("freeLocations", () => {
  test("only free storage cells, never A1 or occupied ones", () => {
    assert.deepEqual(freeLocations(MAP), ["C1", "D1"]);
  });
});

describe("validateLoadForm", () => {
  test("a complete form passes", () => {
    assert.deepEqual(validateLoadForm(GOOD, MAP), {});
  });

  test("every empty or blank field is named at once", () => {
    const errors = validateLoadForm({ ...EMPTY_LOAD_FORM, barcode: "   " }, MAP);
    assert.deepEqual(Object.keys(errors).sort(), ["barcode", "location", "pallet_number", "product_name", "quantity"]);
    assert.equal(errors.barcode, "Barcode is required.");
  });

  test("quantity must be a whole number from 1", () => {
    for (const bad of ["abc", "1.5", "-2", "1e3", "5 kg"]) {
      assert.equal(validateLoadForm({ ...GOOD, quantity: bad }, MAP).quantity, "Quantity must be a whole number.", bad);
    }
    assert.equal(validateLoadForm({ ...GOOD, quantity: "0" }, MAP).quantity, "Quantity must be at least 1.");
    assert.equal(validateLoadForm({ ...GOOD, quantity: " 7 " }, MAP).quantity, undefined);
  });

  test("no upper limit here: the API owns it (one place for the rule)", () => {
    assert.equal(validateLoadForm({ ...GOOD, quantity: "99999999999" }, MAP).quantity, undefined);
  });

  test("destination must be free on the current map", () => {
    assert.equal(validateLoadForm({ ...GOOD, location: "B1" }, MAP).location, "B1 is no longer free. Choose another location.");
    assert.equal(validateLoadForm({ ...GOOD, location: "A1" }, MAP).location, "A1 is no longer free. Choose another location.");
    assert.equal(validateLoadForm({ ...GOOD, location: "c1" }, MAP).location, undefined);
  });

  test("map not loaded yet: the API decides", () => {
    assert.deepEqual(validateLoadForm({ ...GOOD, location: "B1" }, undefined), {});
  });
});

describe("toLoadRequest", () => {
  test("trims text, uppercases the code, quantity as a number", () => {
    assert.deepEqual(toLoadRequest({ pallet_number: " P-9 ", barcode: "123 ", product_name: " Bolts", quantity: " 5 ", location: " c1" }), {
      pallet_number: "P-9", barcode: "123", product_name: "Bolts", quantity: 5, location: "C1",
    });
  });
});

describe("placeApiError", () => {
  test("a 409 on one field lands on that field", () => {
    const error = new ApiError("Location C1 is already occupied by pallet X.", 409, "occupied", "location");
    assert.deepEqual(placeApiError(error), { fields: { location: "Location C1 is already occupied by pallet X." }, form: null });
  });

  test("several field messages from validation are all placed", () => {
    const error = new ApiError("x", 400, "invalid", "quantity", { quantity: ["A valid integer is required."], barcode: ["This field is required."] });
    assert.deepEqual(placeApiError(error).fields, { quantity: "A valid integer is required.", barcode: "This field is required." });
  });

  test("not about an input (network, permission, unknown field): shown above the form", () => {
    for (const error of [
      new ApiError("Can't reach the server.", 0, "network"),
      new ApiError("Your role is not allowed to load pallets.", 403, "http_403"),
      new ApiError("Warehouse 9 does not exist.", 400, "not_found", "warehouse"),
    ]) {
      assert.deepEqual(placeApiError(error), { fields: {}, form: error.message });
    }
  });
});
