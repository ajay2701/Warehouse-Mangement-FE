/**
 * Routes. Every page in navigation.ts gets a route wrapped in its guard, so
 * the menu and the guards read the same list. `SCREENS` must name a screen
 * for every page key (TypeScript checks this).
 */
import { Loader } from "@mantine/core";
import { lazy, Suspense, type ReactNode } from "react";
import { Route, Routes } from "react-router";

import { RequireAuth, RequirePage } from "./auth/guards.tsx";
import { Layout } from "./components/Layout.tsx";
import { NotFound } from "./components/StatusScreens.tsx";
import { PAGES, type PageKey } from "./navigation.ts";
import { LoginPage } from "./pages/LoginPage.tsx";
import { ShuttlePage } from "./pages/ShuttlePage.tsx";
import { UsersPage } from "./pages/UsersPage.tsx";
import { WarehousePage } from "./pages/WarehousePage.tsx";

// The dashboard brings the chart library (about half the app's code), so it is
// downloaded only when someone opens it: technicians never need it.
const DashboardPage = lazy(() => import("./pages/DashboardPage.tsx").then((m) => ({ default: m.DashboardPage })));

const SCREENS: Record<PageKey, ReactNode> = {
  warehouse: <WarehousePage />,
  shuttle: <ShuttlePage />,
  dashboard: (
    <Suspense fallback={<Loader size="sm" aria-label="Loading the dashboard" />}>
      <DashboardPage />
    </Suspense>
  ),
  users: <UsersPage />,
};

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          {PAGES.map((page) => (
            <Route key={page.key} path={page.path} element={<RequirePage page={page}>{SCREENS[page.key]}</RequirePage>} />
          ))}
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
    </Routes>
  );
}
