/**
 * The logged-in user, as the API describes it (`/api/auth/me/` and login).
 *
 * The UI decides what to show from `capabilities`, never from role names, so
 * the role-to-feature rules live in one place: the API (accounts/models.py).
 * Hiding a button is convenience only; the API refuses the request anyway.
 */

import { ApiError, BAD_RESPONSE } from "../api/client.ts";

export const CAPABILITIES = ["operate_stock", "view_dashboard", "manage_users"] as const;
export type Capability = (typeof CAPABILITIES)[number];

export interface CurrentUser {
  id: number;
  username: string;
  role: string;
  capabilities: Record<Capability, boolean>;
}

/** True only if the API said true. Anything missing or odd counts as "no" (fail closed). */
export function hasCapability(user: CurrentUser | null, capability: Capability): boolean {
  return user?.capabilities[capability] === true;
}

/**
 * Checks the shape of a user from the API, so a broken or unexpected reply
 * shows an error instead of crashing somewhere later in the UI.
 * Capabilities the API doesn't mention are false.
 */
export function parseUser(body: unknown): CurrentUser {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (typeof b.id !== "number" || typeof b.username !== "string" || !b.username || typeof b.role !== "string") {
    throw new ApiError("The server sent an unexpected response.", 200, BAD_RESPONSE);
  }
  const raw = (b.capabilities && typeof b.capabilities === "object" ? b.capabilities : {}) as Record<string, unknown>;
  const capabilities = Object.fromEntries(CAPABILITIES.map((c) => [c, raw[c] === true])) as Record<Capability, boolean>;
  return { id: b.id, username: b.username, role: b.role, capabilities };
}
