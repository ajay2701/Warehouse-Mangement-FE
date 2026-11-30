/**
 * The app's single API client, token store and session, wired together:
 * the client reads the token from the store, a 401 clears it, and the
 * session follows the store (so the UI returns to the login page).
 */
import { createAuth } from "../auth/session.ts";
import { createTokenStore, STORAGE_KEY } from "../auth/tokenStore.ts";
import { API_BASE_URL } from "../config.ts";
import { createApiClient } from "./client.ts";

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // access itself can throw when storage is disabled
  }
}

export const tokenStore = createTokenStore(browserStorage());

// Fired in *other* tabs when one tab logs in or out (key null: storage cleared).
window.addEventListener("storage", (event) => {
  if (event.key === STORAGE_KEY || event.key === null) tokenStore.syncFromStorage();
});

export const api = createApiClient({
  baseUrl: API_BASE_URL,
  getToken: tokenStore.getToken,
  onUnauthorized: tokenStore.clear,
});

/** Who is logged in; React reads it through auth/AuthContext.tsx. */
export const auth = createAuth({ api, tokenStore });

export { ApiError } from "./client.ts";
