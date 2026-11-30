/**
 * Route guards. These only decide what the UI shows; the API checks every
 * request on its own, so editing the page in the browser unlocks nothing.
 */
import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router";

import { Checking, NotAllowed, Unavailable } from "../components/StatusScreens.tsx";
import { canOpen, type Page } from "../navigation.ts";
import { useAuth } from "./AuthContext.tsx";
import { loginUrl } from "./redirect.ts";

/** Logged-in pages. Anyone else goes to the login page, which brings them back here afterwards. */
export function RequireAuth() {
  const { state, retry, logout } = useAuth();
  const location = useLocation();

  if (state.status === "loading") return <Checking label="Checking your session…" />;
  if (state.status === "unavailable") {
    return <Unavailable error={state.error} onRetry={() => void retry()} onLogout={() => void logout()} />;
  }
  if (state.status === "anonymous") {
    return <Navigate to={loginUrl(location.pathname + location.search)} replace />;
  }
  return <Outlet />;
}

/** A page that needs a capability. Shows "not available" rather than redirecting, so the reason is clear. */
export function RequirePage({ page, children }: { page: Page; children: ReactNode }) {
  const { user } = useAuth();
  return canOpen(user, page) ? children : <NotAllowed />;
}
