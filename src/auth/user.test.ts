import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { ApiError } from "../api/client.ts";
import { hasCapability, parseUser } from "./user.ts";

const TECH = {
  id: 3, username: "tech", role: "technician",
  capabilities: { operate_stock: true, view_dashboard: false, manage_users: false },
};

describe("parseUser", () => {
  test("a normal user comes through unchanged", () => {
    assert.deepEqual(parseUser(TECH), TECH);
  });

  test("unknown extra capabilities are dropped; missing or non-true ones are false", () => {
    const user = parseUser({ ...TECH, capabilities: { operate_stock: "yes", manage_users: true, fly: true } });
    assert.deepEqual(user.capabilities, { operate_stock: false, view_dashboard: false, manage_users: true });
  });

  test("no capabilities object at all: nothing allowed", () => {
    const user = parseUser({ id: 3, username: "tech", role: "technician" });
    assert.deepEqual(user.capabilities, { operate_stock: false, view_dashboard: false, manage_users: false });
  });

  test("broken shapes are a readable error", () => {
    for (const body of [null, "x", [], {}, { ...TECH, id: "3" }, { ...TECH, username: "" }, { ...TECH, role: null }]) {
      assert.throws(() => parseUser(body), (e: unknown) => e instanceof ApiError && e.code === "bad_response", JSON.stringify(body));
    }
  });
});

describe("hasCapability", () => {
  test("follows the flags, not the role name", () => {
    const user = parseUser(TECH);
    assert.equal(hasCapability(user, "operate_stock"), true);
    assert.equal(hasCapability(user, "manage_users"), false);
    // Same role name, different flags: the flags win.
    assert.equal(hasCapability(parseUser({ ...TECH, capabilities: {} }), "operate_stock"), false);
  });

  test("nobody logged in: nothing allowed", () => {
    assert.equal(hasCapability(null, "operate_stock"), false);
  });
});
