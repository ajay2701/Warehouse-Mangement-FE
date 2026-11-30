/**
 * Gives components the session from session.ts.
 *
 * useSyncExternalStore re-renders a component whenever the session changes,
 * including changes that don't come from React: a 401 inside any request,
 * or another tab logging out.
 */
import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";

import type { Auth, AuthState } from "./session.ts";
import type { CurrentUser } from "./user.ts";

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ auth, children }: { auth: Auth; children: ReactNode }) {
  return <AuthContext value={auth}>{children}</AuthContext>;
}

export interface UseAuth {
  state: AuthState;
  /** The user when logged in, else null. */
  user: CurrentUser | null;
  login: Auth["login"];
  logout: Auth["logout"];
  retry: Auth["start"];
}

export function useAuth(): UseAuth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside <AuthProvider>");
  const state = useSyncExternalStore(auth.subscribe, auth.getState);
  return {
    state,
    user: state.status === "authenticated" ? state.user : null,
    login: auth.login,
    logout: auth.logout,
    retry: auth.start,
  };
}
