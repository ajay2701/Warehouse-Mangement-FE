/**
 * Settings for the Playwright suite, from environment variables (pure, so
 * unit-tested). The evaluator starts the UI and API itself and supplies:
 *
 *   UI_BASE_URL / BASE_URL   where the running UI is
 *   API_BASE_URL             where the running API is (tests call it directly
 *                            to check the server enforces the same rules)
 *   EVAL_<ROLE>_USERNAME / EVAL_<ROLE>_PASSWORD   the seeded demo accounts
 *
 * Credentials are never embedded in tests or printed.
 */

import { API_URL_VARIABLES, baseUrlFrom, serverOptions, type Env } from "./env.ts";

export const UI_URL_VARIABLES = ["UI_BASE_URL", "BASE_URL"] as const;

/** UI under test. Without UI_BASE_URL/BASE_URL: where `npm start` would listen (HOST, PORT). */
export function uiBaseUrl(env: Env): string {
  const { host, port } = serverOptions(env);
  // 0.0.0.0 / :: mean "listen everywhere"; a browser can't open them.
  const reachable = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;
  return baseUrlFrom(env, UI_URL_VARIABLES, `http://${reachable}:${port}`);
}

/** API for direct checks. API_BASE_URL first (the brief names it for the local API), then the UI's own names. */
export function testApiBaseUrl(env: Env): string {
  const names = ["API_BASE_URL", ...API_URL_VARIABLES.filter((n) => n !== "API_BASE_URL")];
  return baseUrlFrom(env, names, "http://127.0.0.1:8000");
}

export const ROLES = ["admin", "auditor", "technician"] as const;
export type Role = (typeof ROLES)[number];

export interface Account {
  username: string;
  password: string;
}

/**
 * All three demo accounts, or an error naming every missing variable, so a
 * misconfigured run stops at once with a clear reason (never a password).
 */
export function demoAccounts(env: Env): Record<Role, Account> {
  const missing: string[] = [];
  const read = (name: string, trim: boolean) => {
    const raw = env[name];
    // Usernames are trimmed like the API does; passwords are used exactly as given.
    const v = trim ? raw?.trim() : raw;
    if (!v || !v.trim()) missing.push(name);
    return v ?? "";
  };
  const accounts = Object.fromEntries(
    ROLES.map((role) => {
      const prefix = `EVAL_${role.toUpperCase()}`;
      return [role, { username: read(`${prefix}_USERNAME`, true), password: read(`${prefix}_PASSWORD`, false) }];
    }),
  ) as Record<Role, Account>;
  if (missing.length) {
    throw new Error(`Playwright needs the demo account variables. Missing or blank: ${missing.join(", ")}. See README "Tests".`);
  }
  return accounts;
}
