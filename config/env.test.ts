// Run with `npm run test:unit` (Node's built-in test runner; no extra dependency).
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { apiBaseUrl, DEFAULT_API_BASE_URL, parsePort, serverOptions } from "./env.ts";

describe("serverOptions", () => {
  test("defaults", () => {
    assert.deepEqual(serverOptions({}), { host: "127.0.0.1", port: 5173, strictPort: true });
  });

  test("honours HOST and PORT", () => {
    assert.deepEqual(serverOptions({ HOST: "0.0.0.0", PORT: "4321" }), { host: "0.0.0.0", port: 4321, strictPort: true });
  });

  test("blank values count as unset", () => {
    assert.deepEqual(serverOptions({ HOST: "  ", PORT: "" }), { host: "127.0.0.1", port: 5173, strictPort: true });
  });

  test("port is always strict", () => {
    assert.equal(serverOptions({ PORT: "3000" }).strictPort, true);
  });
});

describe("parsePort", () => {
  test("boundaries", () => {
    assert.equal(parsePort("1"), 1);
    assert.equal(parsePort("65535"), 65535);
  });

  test("rejects anything that isn't a whole port number", () => {
    for (const bad of ["0", "65536", "-1", "abc", "5173abc", "51.5", "1e3", " 80"]) {
      assert.throws(() => parsePort(bad), /PORT must be a whole number/, bad);
    }
  });
});

describe("apiBaseUrl", () => {
  test("default", () => {
    assert.equal(apiBaseUrl({}), DEFAULT_API_BASE_URL);
  });

  test("each accepted variable", () => {
    for (const name of ["VITE_API_BASE_URL", "REACT_APP_API_BASE_URL", "API_BASE_URL"]) {
      assert.equal(apiBaseUrl({ [name]: "http://127.0.0.1:9000" }), "http://127.0.0.1:9000", name);
    }
  });

  test("precedence: VITE_, then REACT_APP_, then API_BASE_URL", () => {
    const all = { VITE_API_BASE_URL: "http://a", REACT_APP_API_BASE_URL: "http://b", API_BASE_URL: "http://c" };
    assert.equal(apiBaseUrl(all), "http://a");
    assert.equal(apiBaseUrl({ ...all, VITE_API_BASE_URL: "" }), "http://b");
    assert.equal(apiBaseUrl({ API_BASE_URL: "http://c", REACT_APP_API_BASE_URL: " " }), "http://c");
  });

  test("trailing slashes removed, paths kept", () => {
    assert.equal(apiBaseUrl({ API_BASE_URL: "https://api.example.test/" }), "https://api.example.test");
    assert.equal(apiBaseUrl({ API_BASE_URL: "https://example.test/backend//" }), "https://example.test/backend");
  });

  test("rejects relative or non-http URLs, naming the variable", () => {
    assert.throws(() => apiBaseUrl({ VITE_API_BASE_URL: "/api" }), /VITE_API_BASE_URL must be an absolute/);
    assert.throws(() => apiBaseUrl({ API_BASE_URL: "ftp://x" }), /API_BASE_URL must be an absolute/);
    assert.throws(() => apiBaseUrl({ API_BASE_URL: "127.0.0.1:8000" }), /must be an absolute/);
  });
});
