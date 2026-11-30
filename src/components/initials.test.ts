import assert from "node:assert/strict";
import { test } from "node:test";

import { initials } from "./initials.ts";

test("two parts: their first letters; one part: its first two letters", () => {
  assert.equal(initials("demo_admin"), "DA");
  assert.equal(initials("admin"), "AD");
  assert.equal(initials("jane.doe"), "JD");
  assert.equal(initials("Ana Lima Souza"), "AL");
  assert.equal(initials("x"), "X");
});

test("separators in a row or at the ends don't make empty parts", () => {
  assert.equal(initials("__demo__tech"), "DT");
  assert.equal(initials("  bob  "), "BO");
});

test("nothing usable: a placeholder, never an empty avatar", () => {
  assert.equal(initials(""), "?");
  assert.equal(initials("___"), "?");
});
