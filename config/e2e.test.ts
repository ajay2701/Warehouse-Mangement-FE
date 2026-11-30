import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { demoAccounts, testApiBaseUrl, uiBaseUrl } from "./e2e.ts";

const FULL = {
  EVAL_ADMIN_USERNAME: "demo_admin", EVAL_ADMIN_PASSWORD: "admin-pass-1",
  EVAL_AUDITOR_USERNAME: "demo_auditor", EVAL_AUDITOR_PASSWORD: "auditor-pass-1",
  EVAL_TECHNICIAN_USERNAME: "demo_technician", EVAL_TECHNICIAN_PASSWORD: "tech-pass-1",
};

describe("uiBaseUrl", () => {
  test("UI_BASE_URL first, then BASE_URL; trailing slash removed", () => {
    assert.equal(uiBaseUrl({ UI_BASE_URL: "http://127.0.0.1:4000/", BASE_URL: "http://x:1" }), "http://127.0.0.1:4000");
    assert.equal(uiBaseUrl({ BASE_URL: "http://localhost:4001" }), "http://localhost:4001");
  });

  test("neither set: where npm start listens", () => {
    assert.equal(uiBaseUrl({}), "http://127.0.0.1:5173");
    assert.equal(uiBaseUrl({ HOST: "localhost", PORT: "4100" }), "http://localhost:4100");
    assert.equal(uiBaseUrl({ HOST: "0.0.0.0", PORT: "4100" }), "http://127.0.0.1:4100");
  });

  test("not a URL: clear error naming the variable", () => {
    assert.throws(() => uiBaseUrl({ UI_BASE_URL: "127.0.0.1:4000" }), /UI_BASE_URL must be an absolute http\(s\) URL/);
  });
});

describe("testApiBaseUrl", () => {
  test("API_BASE_URL wins over the UI's names", () => {
    assert.equal(testApiBaseUrl({ API_BASE_URL: "http://a:1", VITE_API_BASE_URL: "http://b:2" }), "http://a:1");
    assert.equal(testApiBaseUrl({ REACT_APP_API_BASE_URL: "http://c:3/" }), "http://c:3");
    assert.equal(testApiBaseUrl({}), "http://127.0.0.1:8000");
  });
});

describe("demoAccounts", () => {
  test("reads all three", () => {
    const accounts = demoAccounts(FULL);
    assert.deepEqual(accounts.auditor, { username: "demo_auditor", password: "auditor-pass-1" });
    assert.equal(accounts.technician.username, "demo_technician");
  });

  test("every missing or blank variable is named, and no password is printed", () => {
    const env = { ...FULL, EVAL_ADMIN_PASSWORD: undefined, EVAL_AUDITOR_USERNAME: "  ", EVAL_TECHNICIAN_PASSWORD: "" };
    assert.throws(() => demoAccounts(env), (e: Error) => {
      assert.match(e.message, /EVAL_ADMIN_PASSWORD, EVAL_AUDITOR_USERNAME, EVAL_TECHNICIAN_PASSWORD/);
      assert.doesNotMatch(e.message, /pass-1/);
      return true;
    });
  });

  test("usernames trimmed, passwords kept exactly (spaces can be part of one)", () => {
    const accounts = demoAccounts({ ...FULL, EVAL_ADMIN_USERNAME: " demo_admin ", EVAL_ADMIN_PASSWORD: " pass word " });
    assert.deepEqual(accounts.admin, { username: "demo_admin", password: " pass word " });
  });
});
