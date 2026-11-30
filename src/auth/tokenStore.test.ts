import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { createTokenStore, STORAGE_KEY } from "./tokenStore.ts";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const LATER = "2026-11-30T00:00:00Z";
const EARLIER = "2026-11-29T11:59:59Z";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const brokenStorage = {
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
};

describe("tokenStore", () => {
  test("empty at first", () => {
    assert.equal(createTokenStore(memoryStorage(), () => NOW).getToken(), null);
  });

  test("set, read back, survives a new store on the same storage (page reload)", () => {
    const storage = memoryStorage();
    createTokenStore(storage, () => NOW).set({ token: "abc", expiresAt: LATER });
    const reloaded = createTokenStore(storage, () => NOW);
    assert.equal(reloaded.getToken(), "abc");
    assert.deepEqual(reloaded.getSession(), { token: "abc", expiresAt: LATER });
  });

  test("expired token is dropped without asking the server", () => {
    const storage = memoryStorage();
    const store = createTokenStore(storage, () => NOW);
    store.set({ token: "abc", expiresAt: EARLIER });
    assert.equal(store.getToken(), null);
    assert.equal(storage.data.has(STORAGE_KEY), false);
  });

  test("expires exactly at expiresAt", () => {
    const store = createTokenStore(memoryStorage(), () => Date.parse(LATER));
    store.set({ token: "abc", expiresAt: LATER });
    assert.equal(store.getToken(), null);
  });

  test("clear removes it", () => {
    const storage = memoryStorage();
    const store = createTokenStore(storage, () => NOW);
    store.set({ token: "abc", expiresAt: LATER });
    store.clear();
    assert.equal(store.getToken(), null);
    assert.equal(storage.data.has(STORAGE_KEY), false);
  });

  test("corrupted or foreign values count as logged out", () => {
    for (const raw of ["not json", "null", "{}", '{"token":"","expiresAt":"2030-01-01"}', '{"token":"a","expiresAt":"soon"}', '"abc"']) {
      const storage = memoryStorage();
      storage.data.set(STORAGE_KEY, raw);
      assert.equal(createTokenStore(storage, () => NOW).getToken(), null, raw);
    }
  });

  test("listeners told about set and clear; unsubscribe works", () => {
    const store = createTokenStore(memoryStorage(), () => NOW);
    let calls = 0;
    const unsubscribe = store.subscribe(() => {
      calls += 1;
    });
    store.set({ token: "abc", expiresAt: LATER });
    store.clear();
    assert.equal(calls, 2);
    store.clear(); // already empty: no extra notification (no render loops)
    assert.equal(calls, 2);
    unsubscribe();
    store.set({ token: "x", expiresAt: LATER });
    assert.equal(calls, 2);
  });

  test("expiry noticed on read notifies listeners (UI returns to login)", () => {
    let now = NOW;
    const store = createTokenStore(memoryStorage(), () => now);
    store.set({ token: "abc", expiresAt: LATER });
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    now = Date.parse(LATER) + 1;
    assert.equal(store.getToken(), null);
    assert.equal(calls, 1);
  });

  test("broken storage falls back to memory instead of crashing", () => {
    const store = createTokenStore(brokenStorage, () => NOW);
    store.set({ token: "abc", expiresAt: LATER });
    assert.equal(store.getToken(), "abc");
    store.clear();
    assert.equal(store.getToken(), null);
  });

  test("another tab logs out: stale here until synced, then gone and listeners told", () => {
    const shared = memoryStorage();
    const tabA = createTokenStore(shared, () => NOW);
    const tabB = createTokenStore(shared, () => NOW);
    tabB.set({ token: "abc", expiresAt: LATER });
    let calls = 0;
    tabB.subscribe(() => {
      calls += 1;
    });
    tabA.clear();
    tabB.syncFromStorage();
    assert.equal(tabB.getToken(), null);
    assert.equal(calls, 1);
  });

  test("another tab logs in: synced tab picks up the new token", () => {
    const shared = memoryStorage();
    const tabA = createTokenStore(shared, () => NOW);
    const tabB = createTokenStore(shared, () => NOW);
    tabA.set({ token: "new", expiresAt: LATER });
    tabB.syncFromStorage();
    assert.equal(tabB.getToken(), "new");
  });

  test("sync with unusable storage keeps this tab's memory session", () => {
    const store = createTokenStore(brokenStorage, () => NOW);
    store.set({ token: "abc", expiresAt: LATER });
    store.syncFromStorage();
    assert.equal(store.getToken(), "abc");
  });

  test("no storage at all works in memory", () => {
    const store = createTokenStore(null, () => NOW);
    store.set({ token: "abc", expiresAt: LATER });
    assert.equal(store.getToken(), "abc");
  });
});
