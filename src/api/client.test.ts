// Run with `npm run test:unit`. A fake fetch stands in for the network.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { ApiError, createApiClient, type ClientConfig } from "./client.ts";

const BASE = "http://api.test:8000";

interface Call {
  url: string;
  init: RequestInit;
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

/** A client whose fetch returns `reply` (or runs it) and records every call. */
function setup(reply: Response | ((call: Call) => Promise<Response>) = json(200, {}), overrides: Partial<ClientConfig> = {}) {
  const calls: Call[] = [];
  let token: string | null = "tok123";
  let unauthorized = 0;
  const client = createApiClient({
    baseUrl: BASE,
    getToken: () => token,
    onUnauthorized: () => {
      unauthorized += 1;
    },
    fetch: async (input, init) => {
      const call = { url: String(input), init: init ?? {} };
      calls.push(call);
      return typeof reply === "function" ? reply(call) : reply.clone();
    },
    ...overrides,
  });
  return {
    client,
    calls,
    setToken: (t: string | null) => {
      token = t;
    },
    unauthorizedCount: () => unauthorized,
  };
}

function headers(call: Call): Record<string, string> {
  return call.init.headers as Record<string, string>;
}

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof ApiError, `expected ApiError, got ${String(error)}`);
    return error;
  }
  assert.fail("expected the request to fail");
}

describe("URLs", () => {
  test("paths are joined onto the base URL", async () => {
    const { client, calls } = setup();
    await client.request("/api/locations/");
    await client.request("api/shuttles/");
    assert.deepEqual(calls.map((c) => c.url), [`${BASE}/api/locations/`, `${BASE}/api/shuttles/`]);
  });

  test("trailing slash on the base URL doesn't double up", async () => {
    const { client, calls } = setup(json(200, {}), { baseUrl: `${BASE}/` });
    await client.request("/api/x/");
    assert.equal(calls[0]!.url, `${BASE}/api/x/`);
  });

  test("query params encoded, empty values left out", async () => {
    const { client, calls } = setup();
    await client.request("/api/movements/", {
      query: { type: "LOAD", user: "a b&c", page_size: 10, pallet: undefined, since: null, location: "" },
    });
    const url = new URL(calls[0]!.url);
    assert.deepEqual([...url.searchParams.entries()], [["type", "LOAD"], ["user", "a b&c"], ["page_size", "10"]]);
  });

  test("absolute URLs to our API are allowed (pagination links)", async () => {
    const { client, calls } = setup();
    await client.request(`${BASE}/api/movements/?cursor=abc`);
    assert.equal(calls[0]!.url, `${BASE}/api/movements/?cursor=abc`);
  });

  test("the token is never sent to another origin", async () => {
    const { client, calls } = setup();
    for (const url of ["http://evil.test/api/", `${BASE}.evil.test/api/`, "http://api.test:9999/api/", "https://api.test:8000/api/"]) {
      const error = await rejection(client.request(url));
      assert.equal(error.code, "foreign_url", url);
    }
    assert.equal(calls.length, 0);
  });
});

describe("requests", () => {
  test("token attached, JSON body sent", async () => {
    const { client, calls } = setup();
    await client.request("/api/pallets/", { method: "POST", body: { location: "B2", quantity: 3 } });
    const call = calls[0]!;
    assert.equal(call.init.method, "POST");
    assert.equal(headers(call).Authorization, "Token tok123");
    assert.equal(headers(call)["Content-Type"], "application/json");
    assert.deepEqual(JSON.parse(String(call.init.body)), { location: "B2", quantity: 3 });
  });

  test("GET by default, no body, no content type", async () => {
    const { client, calls } = setup();
    await client.request("/api/x/");
    assert.equal(calls[0]!.init.method, "GET");
    assert.equal(calls[0]!.init.body, undefined);
    assert.equal(headers(calls[0]!)["Content-Type"], undefined);
  });

  test("no token, no Authorization header", async () => {
    const { client, calls, setToken } = setup();
    setToken(null);
    await client.request("/api/x/");
    assert.equal(headers(calls[0]!).Authorization, undefined);
  });

  test("auth: false sends no token even when logged in", async () => {
    const { client, calls } = setup();
    await client.request("/api/auth/login/", { method: "POST", body: {}, auth: false });
    assert.equal(headers(calls[0]!).Authorization, undefined);
  });

  test("an explicit token is sent even with auth: false (logout after clearing the store)", async () => {
    const { client, calls, setToken } = setup();
    setToken(null);
    await client.request("/api/auth/logout/", { method: "POST", auth: false, token: "old-token" });
    assert.equal(headers(calls[0]!).Authorization, "Token old-token");
  });

  test("token read at request time, not when the client was made", async () => {
    const { client, calls, setToken } = setup();
    setToken("new-token");
    await client.request("/api/x/");
    assert.equal(headers(calls[0]!).Authorization, "Token new-token");
  });
});

describe("responses", () => {
  test("JSON returned", async () => {
    const { client } = setup(json(200, { users: [1, 2] }));
    assert.deepEqual(await client.request("/api/users/"), { users: [1, 2] });
  });

  test("204 returns undefined", async () => {
    const { client } = setup(new Response(null, { status: 204 }));
    assert.equal(await client.request("/api/auth/logout/", { method: "POST" }), undefined);
  });

  test("2xx that isn't JSON is an error, not a crash", async () => {
    const { client } = setup(new Response("<html>hi</html>", { status: 200 }));
    assert.equal((await rejection(client.request("/api/x/"))).code, "bad_response");
  });
});

describe("errors", () => {
  test("the API's error shape is kept", async () => {
    const body = {
      detail: "Location B2 is already occupied.", code: "occupied", field: "location",
      errors: { location: ["Location B2 is already occupied."] },
    };
    const { client } = setup(json(409, body));
    const error = await rejection(client.request("/api/pallets/", { method: "POST", body: {} }));
    assert.equal(error.message, body.detail);
    assert.deepEqual([error.status, error.code, error.field], [409, "occupied", "location"]);
    assert.deepEqual(error.fieldErrors, body.errors);
  });

  test("several messages per field kept; odd values dropped", async () => {
    const { client } = setup(json(400, {
      detail: "password: too short", code: "invalid", field: "password",
      errors: { password: ["too short", "too common", 7], non_field_errors: "single" },
    }));
    const error = await rejection(client.request("/api/users/"));
    assert.deepEqual(error.fieldErrors, { password: ["too short", "too common"], non_field_errors: ["single"] });
  });

  test("403 with only detail", async () => {
    const { client, unauthorizedCount } = setup(json(403, { detail: "Only admins can manage users." }));
    const error = await rejection(client.request("/api/users/"));
    assert.deepEqual([error.status, error.code, error.message, error.field], [403, "http_403", "Only admins can manage users.", null]);
    assert.deepEqual(error.fieldErrors, {});
    assert.equal(unauthorizedCount(), 0); // 403 is "not allowed", not "logged out"
  });

  test("non-JSON error page gets a readable message", async () => {
    const { client } = setup(new Response("<html>Bad Gateway</html>", { status: 502 }));
    const error = await rejection(client.request("/api/x/"));
    assert.deepEqual([error.status, error.code], [502, "http_502"]);
    assert.equal(error.message, "The server had a problem. Please try again.");
  });

  test("throttled login", async () => {
    const { client } = setup(json(429, { detail: "Request was throttled. Expected available in 30 seconds." }));
    const error = await rejection(client.request("/api/auth/login/", { auth: false }));
    assert.equal(error.status, 429);
    assert.match(error.message, /throttled/);
  });

  test("network failure", async () => {
    const { client } = setup(async () => {
      throw new TypeError("Failed to fetch");
    });
    const error = await rejection(client.request("/api/x/"));
    assert.deepEqual([error.status, error.code], [0, "network"]);
  });
});

describe("401 handling", () => {
  test("401 on a normal request logs out", async () => {
    const { client, unauthorizedCount } = setup(json(401, { detail: "Token has expired. Please log in again." }));
    const error = await rejection(client.request("/api/locations/"));
    assert.equal(error.message, "Token has expired. Please log in again.");
    assert.equal(unauthorizedCount(), 1);
  });

  test("401 on login (wrong password) does not log out", async () => {
    const { client, unauthorizedCount } = setup(json(401, { detail: "Invalid username or password." }));
    const error = await rejection(client.request("/api/auth/login/", { method: "POST", auth: false }));
    assert.equal(error.message, "Invalid username or password.");
    assert.equal(unauthorizedCount(), 0);
  });
});

describe("cancel and timeout", () => {
  /** A fetch that never answers, but rejects when its signal aborts (like the real one). */
  const hang = (call: Call) =>
    new Promise<Response>((_, reject) => {
      call.init.signal!.addEventListener("abort", () => reject(call.init.signal!.reason));
    });

  test("timeout becomes a readable ApiError", async () => {
    const { client } = setup(hang);
    const error = await rejection(client.request("/api/x/", { timeoutMs: 20 }));
    assert.equal(error.code, "timeout");
  });

  test("client default timeout used", async () => {
    const { client } = setup(hang, { timeoutMs: 20 });
    assert.equal((await rejection(client.request("/api/x/"))).code, "timeout");
  });

  test("caller cancelling is passed through as-is, not shown as an error", async () => {
    const { client } = setup(hang);
    const controller = new AbortController();
    const promise = client.request("/api/x/", { signal: controller.signal });
    controller.abort();
    await assert.rejects(promise, (error: unknown) => !(error instanceof ApiError) && (error as Error).name === "AbortError");
  });
});
