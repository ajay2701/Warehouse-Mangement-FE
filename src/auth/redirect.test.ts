import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { HOME, loginUrl, safeNext } from "./redirect.ts";

describe("safeNext", () => {
  test("paths inside the app are kept, with their query", () => {
    for (const path of ["/", "/users", "/dashboard?days=7", "/shuttle#top"]) assert.equal(safeNext(path), path);
  });

  test("nothing given: home", () => {
    for (const value of [null, undefined, ""]) assert.equal(safeNext(value), HOME);
  });

  test("other sites are refused (open redirect)", () => {
    const attacks = [
      "https://evil.test", "http://evil.test/users", "//evil.test", "/\\evil.test", "javascript:alert(1)",
      "evil.test", "/\t/evil.test", "/\n/evil.test", " /users",
    ];
    for (const value of attacks) assert.equal(safeNext(value), HOME, JSON.stringify(value));
  });

  test("the login page itself isn't a target (would loop)", () => {
    for (const value of ["/login", "/login?next=/users", "/login/"]) assert.equal(safeNext(value), HOME, value);
    assert.equal(safeNext("/loginx"), "/loginx"); // only the login page itself
  });
});

describe("loginUrl", () => {
  test("carries the page to come back to, encoded", () => {
    assert.equal(loginUrl("/dashboard?days=7&x=1"), "/login?next=%2Fdashboard%3Fdays%3D7%26x%3D1");
  });

  test("home or unsafe: plain /login", () => {
    assert.equal(loginUrl("/"), "/login");
    assert.equal(loginUrl("//evil.test"), "/login");
  });
});
