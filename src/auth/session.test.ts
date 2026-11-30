// The real API client and token store; only fetch is fake.
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { ApiError, createApiClient } from "../api/client.ts";
import { createAuth, LOGIN_API_PATH, LOGOUT_API_PATH, ME_PATH, type AuthState } from "./session.ts";
import { createTokenStore, STORAGE_KEY } from "./tokenStore.ts";

const BASE = "http://api.test";
const NOW = Date.parse("2026-11-29T12:00:00Z");
const LATER = "2026-11-30T00:00:00Z";

const ADMIN = {
  id: 1, username: "admin", role: "admin",
  capabilities: { operate_stock: true, view_dashboard: true, manage_users: true },
};
const AUDITOR = {
  id: 2, username: "auditor", role: "auditor",
  capabilities: { operate_stock: false, view_dashboard: true, manage_users: false },
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

interface Sent {
  method: string;
  path: string;
  authorization: string | undefined;
  body: unknown;
}

type Handler = (sent: Sent) => Response | Promise<Response>;

/** One browser tab: its own store, client and session, on `storage` (shared between tabs if given). */
function tab(handler: Handler, storage = memoryStorage()) {
  const sent: Sent[] = [];
  const tokenStore = createTokenStore(storage, () => NOW);
  const api = createApiClient({
    baseUrl: BASE,
    getToken: tokenStore.getToken,
    onUnauthorized: tokenStore.clear,
    fetch: async (input, init = {}) => {
      const s: Sent = {
        method: init.method ?? "GET",
        path: new URL(String(input)).pathname,
        authorization: (init.headers as Record<string, string>).Authorization,
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      };
      sent.push(s);
      return handler(s);
    },
  });
  const auth = createAuth({ api, tokenStore, now: () => NOW });
  return { auth, api, tokenStore, storage, sent };
}

/** A pretend API: login accepts admin/right-pass; /me/ answers per token. */
function fakeApi(users: Record<string, unknown> = { "tok-admin": ADMIN, "tok-auditor": AUDITOR }): Handler {
  return ({ method, path, authorization, body }) => {
    const token = authorization?.replace("Token ", "");
    if (path === LOGIN_API_PATH && method === "POST") {
      const b = body as { username: string; password: string };
      if (b.username === "admin" && b.password === "right-pass") {
        return json(200, { token: "tok-admin", expires_at: LATER, user: ADMIN });
      }
      return json(401, { detail: "Invalid username or password." });
    }
    if (!token || !(token in users)) return json(401, { detail: "Invalid token." });
    if (path === ME_PATH) return json(200, users[token]);
    if (path === LOGOUT_API_PATH) return new Response(null, { status: 204 });
    if (path === "/api/users/") return json(403, { detail: "Only admins can manage users." });
    return json(200, {});
  };
}

function store(storage: ReturnType<typeof memoryStorage>, token: string) {
  storage.data.set(STORAGE_KEY, JSON.stringify({ token, expiresAt: LATER }));
}

function statusOf(state: AuthState): string {
  if (state.status === "anonymous") return `anonymous${state.ended ? " (ended)" : ""}`;
  if (state.status === "authenticated") return `authenticated as ${state.user.username}`;
  return state.status;
}

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof ApiError);
    return error;
  }
  assert.fail("expected a rejection");
}

describe("startup", () => {
  test("no stored token: anonymous, and the API isn't asked", async () => {
    const t = tab(fakeApi());
    await t.auth.start();
    assert.equal(statusOf(t.auth.getState()), "anonymous");
    assert.equal(t.sent.length, 0);
  });

  test("stored token is checked with /me/: loading, then logged in", async () => {
    const storage = memoryStorage();
    store(storage, "tok-auditor");
    const t = tab(fakeApi(), storage);
    const seen: string[] = [];
    t.auth.subscribe(() => seen.push(statusOf(t.auth.getState())));
    await t.auth.start();
    assert.deepEqual(seen, ["loading", "authenticated as auditor"]);
    assert.deepEqual(t.sent.map((s) => [s.path, s.authorization]), [[ME_PATH, "Token tok-auditor"]]);
  });

  test("stored token rejected (expired, revoked, deactivated): anonymous, ended, token gone", async () => {
    const storage = memoryStorage();
    store(storage, "tok-revoked");
    const t = tab(fakeApi(), storage);
    await t.auth.start();
    assert.equal(statusOf(t.auth.getState()), "anonymous (ended)");
    assert.equal(t.tokenStore.getToken(), null);
  });

  test("API down: unavailable, token KEPT; try again once it's up", async () => {
    let up = false;
    const api = fakeApi();
    const storage = memoryStorage();
    store(storage, "tok-admin");
    const t = tab((s) => (up ? api(s) : Promise.reject(new TypeError("Failed to fetch"))), storage);
    await t.auth.start();
    const state = t.auth.getState();
    assert.equal(state.status, "unavailable");
    assert.equal(state.status === "unavailable" && state.error.code, "network");
    assert.equal(t.tokenStore.getToken(), "tok-admin");
    up = true;
    await t.auth.start();
    assert.equal(statusOf(t.auth.getState()), "authenticated as admin");
  });

  test("/me/ answers with something odd: unavailable, not a crash", async () => {
    const storage = memoryStorage();
    store(storage, "tok-admin");
    const t = tab(() => json(200, { hello: "world" }), storage);
    await t.auth.start();
    const state = t.auth.getState();
    assert.equal(state.status === "unavailable" && state.error.code, "bad_response");
  });
});

describe("login", () => {
  test("success: token and expiry stored, user from the response, no extra /me/ call", async () => {
    const t = tab(fakeApi());
    await t.auth.start();
    await t.auth.login("admin", "right-pass");
    assert.equal(statusOf(t.auth.getState()), "authenticated as admin");
    assert.deepEqual(JSON.parse(t.storage.data.get(STORAGE_KEY)!), { token: "tok-admin", expiresAt: LATER });
    assert.deepEqual(t.sent.map((s) => s.path), [LOGIN_API_PATH]);
    assert.deepEqual(t.sent[0]!.body, { username: "admin", password: "right-pass" });
  });

  test("login never sends an old token (a stale one must not block logging in again)", async () => {
    const storage = memoryStorage();
    store(storage, "tok-stale");
    const t = tab(fakeApi(), storage);
    await t.auth.login("admin", "right-pass");
    assert.equal(t.sent[0]!.authorization, undefined);
  });

  test("wrong password: the API's message is thrown, still anonymous, not 'ended'", async () => {
    const t = tab(fakeApi());
    await t.auth.start();
    const error = await rejection(t.auth.login("admin", "nope"));
    assert.equal(error.message, "Invalid username or password.");
    assert.equal(statusOf(t.auth.getState()), "anonymous");
    assert.equal(t.tokenStore.getToken(), null);
  });

  test("response without a token: error, nothing stored", async () => {
    const t = tab(() => json(200, { user: ADMIN, expires_at: LATER }));
    await t.auth.start();
    assert.equal((await rejection(t.auth.login("admin", "x"))).code, "bad_response");
    assert.equal(t.tokenStore.getToken(), null);
    assert.equal(statusOf(t.auth.getState()), "anonymous");
  });

  test("response without a valid user: error, nothing stored", async () => {
    const t = tab(() => json(200, { token: "t", expires_at: LATER, user: { id: "1" } }));
    assert.equal((await rejection(t.auth.login("admin", "x"))).code, "bad_response");
    assert.equal(t.tokenStore.getToken(), null);
  });

  test("expiry already past by this device's clock: a clear message, not a login that silently doesn't stick", async () => {
    const t = tab(() => json(200, { token: "t", expires_at: "2026-11-29T11:00:00Z", user: ADMIN }));
    await t.auth.start();
    const error = await rejection(t.auth.login("admin", "x"));
    assert.equal(error.code, "clock");
    assert.match(error.message, /clock/);
    assert.equal(statusOf(t.auth.getState()), "anonymous");
  });
});

describe("logout", () => {
  test("token cleared BEFORE the request finishes; the server is still told", async () => {
    let release!: () => void;
    const api = fakeApi();
    const t = tab((s) => (s.path === LOGOUT_API_PATH ? new Promise((r) => (release = () => r(api(s) as Response))) : api(s)));
    await t.auth.login("admin", "right-pass");
    const done = t.auth.logout();
    // The request is still in flight, but this browser no longer holds the token.
    assert.equal(t.tokenStore.getToken(), null);
    assert.equal(t.storage.data.has(STORAGE_KEY), false);
    assert.equal(statusOf(t.auth.getState()), "anonymous");
    release();
    await done;
    const logoutCall = t.sent.find((s) => s.path === LOGOUT_API_PATH)!;
    assert.equal(logoutCall.authorization, "Token tok-admin");
  });

  test("API unreachable: still logged out here, no error thrown", async () => {
    const api = fakeApi();
    const t = tab((s) => (s.path === LOGOUT_API_PATH ? Promise.reject(new TypeError("Failed to fetch")) : api(s)));
    await t.auth.login("admin", "right-pass");
    await t.auth.logout();
    assert.equal(statusOf(t.auth.getState()), "anonymous");
  });

  test("logging out with no session sends nothing", async () => {
    const t = tab(fakeApi());
    await t.auth.start();
    await t.auth.logout();
    assert.equal(t.sent.length, 0);
  });
});

describe("while logged in", () => {
  test("a 401 on any request ends the session (UI returns to login)", async () => {
    const storage = memoryStorage();
    store(storage, "tok-admin");
    const users: Record<string, unknown> = { "tok-admin": ADMIN };
    const t = tab(fakeApi(users), storage);
    await t.auth.start();
    delete users["tok-admin"]; // e.g. an admin deactivated this user
    await assert.rejects(t.api.request("/api/locations/"));
    assert.equal(statusOf(t.auth.getState()), "anonymous (ended)");
  });

  test("a 403 does NOT end the session", async () => {
    const storage = memoryStorage();
    store(storage, "tok-admin");
    const t = tab(fakeApi(), storage);
    await t.auth.start();
    await assert.rejects(t.api.request("/api/users/"));
    assert.equal(statusOf(t.auth.getState()), "authenticated as admin");
  });

  test("logging out while the startup check is slow: the late answer doesn't log back in", async () => {
    let release!: () => void;
    const api = fakeApi();
    const storage = memoryStorage();
    store(storage, "tok-admin");
    const t = tab((s) => (s.path === ME_PATH ? new Promise((r) => (release = () => r(api(s) as Response))) : api(s)), storage);
    const starting = t.auth.start();
    await t.auth.logout();
    release();
    await starting;
    assert.equal(statusOf(t.auth.getState()), "anonymous");
  });

  test("logging in while the startup check is slow: the late answer doesn't replace the new user", async () => {
    let release!: () => void;
    const api = fakeApi();
    const storage = memoryStorage();
    store(storage, "tok-auditor");
    const t = tab((s) => (s.path === ME_PATH ? new Promise((r) => (release = () => r(api(s) as Response))) : api(s)), storage);
    const starting = t.auth.start();
    await t.auth.login("admin", "right-pass");
    release();
    await starting;
    assert.equal(statusOf(t.auth.getState()), "authenticated as admin");
  });
});

describe("other tabs (shared storage)", () => {
  test("another tab logs out: this tab follows once told", async () => {
    const shared = memoryStorage();
    const a = tab(fakeApi(), shared);
    const b = tab(fakeApi(), shared);
    await a.auth.login("admin", "right-pass");
    await b.auth.start();
    assert.equal(statusOf(b.auth.getState()), "authenticated as admin");
    await a.auth.logout();
    b.tokenStore.syncFromStorage(); // what the browser's storage event triggers
    assert.equal(statusOf(b.auth.getState()), "anonymous (ended)");
  });

  test("another tab logs in as someone else: this tab asks /me/ and switches user", async () => {
    const shared = memoryStorage();
    store(shared, "tok-auditor");
    const b = tab(fakeApi(), shared);
    await b.auth.start();
    assert.equal(statusOf(b.auth.getState()), "authenticated as auditor");
    store(shared, "tok-admin"); // tab A wrote a new session
    b.tokenStore.syncFromStorage();
    await new Promise((r) => setTimeout(r, 0)); // let the /me/ request finish
    assert.equal(statusOf(b.auth.getState()), "authenticated as admin");
  });
});
