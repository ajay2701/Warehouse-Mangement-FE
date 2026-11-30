import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { parseUser } from "./auth/user.ts";
import { canOpen, PAGES, visiblePages } from "./navigation.ts";

function userWith(flags: Record<string, boolean>, role = "x") {
  return parseUser({ id: 1, username: "u", role, capabilities: flags });
}

const ADMIN = userWith({ operate_stock: true, view_dashboard: true, manage_users: true }, "admin");
const AUDITOR = userWith({ view_dashboard: true }, "auditor");
const TECHNICIAN = userWith({ operate_stock: true }, "technician");

const keys = (user: Parameters<typeof visiblePages>[0]) => visiblePages(user).map((p) => p.key);

describe("menu per role (the brief's access rules)", () => {
  test("admin sees everything", () => {
    assert.deepEqual(keys(ADMIN), ["warehouse", "shuttle", "dashboard", "users"]);
  });

  test("auditor: dashboard, no user admin", () => {
    assert.deepEqual(keys(AUDITOR), ["warehouse", "shuttle", "dashboard"]);
  });

  test("technician: no dashboard, no user admin", () => {
    assert.deepEqual(keys(TECHNICIAN), ["warehouse", "shuttle"]);
  });

  test("nobody logged in: nothing", () => {
    assert.deepEqual(keys(null), []);
  });
});

describe("pages", () => {
  test("keys and paths are unique", () => {
    assert.equal(new Set(PAGES.map((p) => p.key)).size, PAGES.length);
    assert.equal(new Set(PAGES.map((p) => p.path)).size, PAGES.length);
  });

  test("guard and menu agree for every page and role", () => {
    for (const user of [ADMIN, AUDITOR, TECHNICIAN, null]) {
      const shown = new Set(keys(user));
      for (const page of PAGES) assert.equal(canOpen(user, page), shown.has(page.key), `${user?.role} ${page.key}`);
    }
  });
});
