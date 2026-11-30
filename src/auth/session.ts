/**
 * Who is logged in, as a small state machine the UI subscribes to.
 *
 *   loading        a stored token is being checked with GET /api/auth/me/
 *   anonymous      no valid token: show the login page
 *                  (`ended`: a session existed and ended without the user
 *                  logging out: expired, revoked, deactivated, or another tab
 *                  logged out; the login page says so)
 *   authenticated  `user` came from the API
 *   unavailable    a token exists but couldn't be checked (API down or
 *                  waking up). The token is kept: being offline is not a
 *                  reason to log someone out. The UI offers "Try again".
 *
 * The token store is the source of truth for the token. This module follows
 * it, so a 401 anywhere (the API client clears the token) or a change in
 * another tab moves the UI to the right state without extra wiring.
 *
 * No React here, so it is unit-tested under Node; AuthContext.tsx connects it.
 */

import { ApiError, BAD_RESPONSE, type ApiClient } from "../api/client.ts";
import type { TokenStore } from "./tokenStore.ts";
import { parseUser, type CurrentUser } from "./user.ts";

export type AuthState =
  | { status: "loading" }
  | { status: "anonymous"; ended: boolean }
  | { status: "authenticated"; user: CurrentUser }
  | { status: "unavailable"; error: ApiError };

export interface Auth {
  getState(): AuthState;
  subscribe(listener: () => void): () => void;
  /** Check the stored token (on startup, and "Try again"). */
  start(): Promise<void>;
  /** Throws ApiError (wrong password, throttled, network...) for the form to show. */
  login(username: string, password: string): Promise<void>;
  /** Never throws: the local session ends even if the API can't be reached. */
  logout(): Promise<void>;
}

export const ME_PATH = "/api/auth/me/";
export const LOGIN_API_PATH = "/api/auth/login/";
export const LOGOUT_API_PATH = "/api/auth/logout/";

const CLOCK_WRONG =
  "This device's clock looks wrong, so the login can't be kept. Correct the date and time, then try again.";

interface Deps {
  api: ApiClient;
  tokenStore: TokenStore;
  now?: () => number;
}

export function createAuth({ api, tokenStore, now = Date.now }: Deps): Auth {
  let state: AuthState = { status: "loading" };
  /** The token `state` belongs to. Lets the store listener ignore our own changes. */
  let token: string | null = null;
  /**
   * Bumped by every action. A request that finishes after a newer action
   * started (e.g. a slow /me/ check, then the user logs in) is ignored, so
   * an old answer never overwrites a newer state.
   */
  let generation = 0;
  const listeners = new Set<() => void>();

  function setState(next: AuthState) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  // Follow the token store: the API client clears it on 401, other tabs
  // change it through the `storage` event.
  tokenStore.subscribe(() => {
    const current = tokenStore.getToken();
    if (current === token) return; // our own login/logout, or nothing changed
    if (current === null) {
      token = null;
      generation += 1; // cancels any check still in flight
      setState({ status: "anonymous", ended: true });
    } else {
      void start(); // another tab logged in, maybe as someone else: ask who
    }
  });

  async function start(): Promise<void> {
    const run = ++generation;
    token = tokenStore.getToken();
    if (token === null) {
      setState({ status: "anonymous", ended: false });
      return;
    }
    setState({ status: "loading" });
    try {
      const user = parseUser(await api.request(ME_PATH));
      if (run === generation) setState({ status: "authenticated", user });
    } catch (error) {
      if (run !== generation) return; // a newer action already decided the state
      if (!(error instanceof ApiError)) throw error;
      // On 401 the client cleared the token and the listener above already
      // moved to "anonymous" (and bumped `generation`), so we don't get here.
      setState({ status: "unavailable", error });
    }
  }

  async function login(username: string, password: string): Promise<void> {
    const run = ++generation;
    const body = await api.request<Record<string, unknown>>(LOGIN_API_PATH, {
      method: "POST",
      body: { username, password },
      auth: false, // a 401 here means "wrong password", not "log out"
    });
    const user = parseUser(body.user);
    const newToken = body.token;
    const expiresAt = body.expires_at;
    if (typeof newToken !== "string" || !newToken || typeof expiresAt !== "string" || Number.isNaN(Date.parse(expiresAt))) {
      throw new ApiError("The server sent an unexpected response.", 200, BAD_RESPONSE);
    }
    // The store drops tokens whose expiry has passed by this device's clock.
    // Saying so beats a login that silently doesn't stick.
    if (Date.parse(expiresAt) <= now()) throw new ApiError(CLOCK_WRONG, 0, "clock");
    if (run !== generation) return; // logged out or changed elsewhere meanwhile
    token = newToken; // first, so the store listener sees our own change
    tokenStore.set({ token: newToken, expiresAt });
    setState({ status: "authenticated", user });
  }

  async function logout(): Promise<void> {
    generation += 1;
    const old = tokenStore.getToken();
    // End the session here first: the UI leaves at once, and a slow or lost
    // request can't leave a usable token behind in this browser.
    token = null;
    tokenStore.clear();
    setState({ status: "anonymous", ended: false });
    if (old === null) return;
    try {
      // Delete the token on the server too, so a copy of it stops working.
      await api.request(LOGOUT_API_PATH, { method: "POST", auth: false, token: old });
    } catch {
      // Best effort: if this fails the token still expires on its own.
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start,
    login,
    logout,
  };
}
