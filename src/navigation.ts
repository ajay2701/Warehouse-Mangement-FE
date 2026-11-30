/**
 * The app's pages and who may open them: one list used by both the menu and
 * the route guards, so a page can't be hidden in one and open in the other.
 *
 * `capability` is a flag from the API (see auth/user.ts). Pages without one
 * are open to every logged-in role (the brief: all roles see the shuttle).
 * Load and unload aren't pages: they are actions on the warehouse map, shown
 * only with `operate_stock`.
 */

import { hasCapability, type Capability, type CurrentUser } from "./auth/user.ts";

export interface Page {
  key: string;
  path: string;
  label: string;
  capability?: Capability;
}

export const PAGES = [
  { key: "warehouse", path: "/", label: "Warehouse" },
  { key: "shuttle", path: "/shuttle", label: "Shuttle" },
  { key: "dashboard", path: "/dashboard", label: "Dashboard", capability: "view_dashboard" },
  { key: "users", path: "/users", label: "Users", capability: "manage_users" },
] as const satisfies readonly Page[];

export type PageKey = (typeof PAGES)[number]["key"];

export function canOpen(user: CurrentUser | null, page: Page): boolean {
  return user !== null && (page.capability === undefined || hasCapability(user, page.capability));
}

export function visiblePages(user: CurrentUser | null): Page[] {
  return PAGES.filter((page) => canOpen(user, page));
}
