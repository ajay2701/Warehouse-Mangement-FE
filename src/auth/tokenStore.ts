/**
 * Where the login token lives between requests and page reloads.
 *
 * Kept in localStorage so a reload doesn't log the user out. The trade-off:
 * any script running on the page could read it (XSS). The app renders no
 * user-supplied HTML (React escapes text) and the token expires (12 h by
 * default, set by the API), which limits the risk; see DESIGN.md.
 *
 * Listeners are told about every change, so the UI can return to the login
 * page when the API client clears the token after a 401.
 */

export interface Session {
  token: string;
  /** ISO timestamp from the login response. */
  expiresAt: string;
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const STORAGE_KEY = "wms.session";

export interface TokenStore {
  /** The token, or null if there is none or it has expired. */
  getToken(): string | null;
  getSession(): Session | null;
  set(session: Session): void;
  clear(): void;
  /** Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /**
   * Another tab changed the stored session (the browser's `storage` event):
   * adopt what storage now holds and tell listeners. Without this, a tab
   * would stay logged in from its memory copy after another tab logged out.
   */
  syncFromStorage(): void;
}

function isSession(value: unknown): value is Session {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.token === "string" && v.token !== "" && typeof v.expiresAt === "string"
    && !Number.isNaN(Date.parse(v.expiresAt));
}

/** `storage` may be null or throw (private mode, disabled); then the session lives in memory only. */
export function createTokenStore(storage: StorageLike | null, now: () => number = Date.now): TokenStore {
  let memory: Session | null = null;
  const listeners = new Set<() => void>();

  /** What storage holds; `undefined` if storage is missing or unusable. */
  function readStorage(): Session | null | undefined {
    if (!storage) return undefined;
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (raw === null) return null;
      const parsed: unknown = JSON.parse(raw);
      return isSession(parsed) ? parsed : null; // corrupted or old format: treat as logged out
    } catch {
      return undefined;
    }
  }

  function read(): Session | null {
    const stored = readStorage();
    // Nothing usable in storage may mean saving failed (storage full), so memory
    // still counts. Another tab's logout reaches us via syncFromStorage.
    return stored ?? memory;
  }

  function write(session: Session | null) {
    memory = session;
    if (storage) {
      try {
        if (session) storage.setItem(STORAGE_KEY, JSON.stringify(session));
        else storage.removeItem(STORAGE_KEY);
      } catch {
        // Storage full or blocked: memory still holds it for this tab.
      }
    }
    listeners.forEach((listener) => listener());
  }

  function getSession(): Session | null {
    const session = read();
    if (session && Date.parse(session.expiresAt) <= now()) {
      write(null);
      return null;
    }
    return session;
  }

  return {
    getSession,
    getToken: () => getSession()?.token ?? null,
    set: (session) => write(session),
    clear: () => {
      if (read() !== null || memory !== null) write(null);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    syncFromStorage() {
      const stored = readStorage();
      if (stored === undefined) return; // can't see storage, so nothing changed for us
      memory = stored;
      listeners.forEach((listener) => listener());
    },
  };
}
