/**
 * Shared helpers for the specs.
 *
 * - `accounts`: the demo users from EVAL_* (never written into a test).
 * - `loginThroughForm`: uses the real login page. Used where the login page
 *   is what's under test.
 * - `signIn`: logs in through the API and puts the session in the browser,
 *   for tests about something else. Faster, and keeps the number of logins
 *   (which the API rate-limits) low.
 * - `apiAs`: calls the API directly with a token, to check the server
 *   enforces the same rule the UI shows.
 */
import { test as base, expect, type APIRequestContext, type Page } from "@playwright/test";

import { demoAccounts, testApiBaseUrl, type Account, type Role } from "../config/e2e.ts";
import { STORAGE_KEY } from "../src/auth/tokenStore.ts";

export const accounts = demoAccounts(process.env);
export const API = testApiBaseUrl(process.env);

/** What each role may open, per the brief (asserted, not derived from the app). */
export const MENU: Record<Role, string[]> = {
  admin: ["warehouse", "shuttle", "dashboard", "users"],
  auditor: ["warehouse", "shuttle", "dashboard"],
  technician: ["warehouse", "shuttle"],
};

export async function loginThroughForm(page: Page, account: Account) {
  await page.getByLabel("Username").fill(account.username);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Log in" }).click();
}

export interface ApiSession {
  token: string;
  expires_at: string;
}

export async function apiLogin(request: APIRequestContext, role: Role): Promise<ApiSession> {
  const response = await request.post(`${API}/api/auth/login/`, { data: accounts[role] });
  const hint = response.status() === 429
    ? " (the API's login rate limit was hit: run the API with a higher LOGIN_THROTTLE_RATE, e.g. 300/min as in its evaluation.json)"
    : "";
  expect(response.status(), `API login as ${role}${hint}`).toBe(200);
  return (await response.json()) as ApiSession;
}

/** GET an API path with a token; returns the status. */
export async function apiStatus(request: APIRequestContext, path: string, token: string): Promise<number> {
  const response = await request.get(`${API}${path}`, { headers: { Authorization: `Token ${token}` } });
  return response.status();
}

/** The session the UI has stored, or null. */
export async function storedSession(page: Page): Promise<{ token: string; expiresAt: string } | null> {
  const raw = await page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY);
  return raw ? JSON.parse(raw) : null;
}

export async function menuKeys(page: Page): Promise<string[]> {
  return page.locator("[data-testid^=nav-]").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.testid!.slice(4)));
}

/**
 * Log `page` in as `role` through the API and open `path`. Works for any page,
 * including one in a second browser context (another user's session).
 */
export async function signInPage(page: Page, request: APIRequestContext, role: Role, path = "/"): Promise<ApiSession> {
  const session = await apiLogin(request, role);
  // Open the app once so localStorage belongs to its origin, store the
  // session the way the login page would, then go to the page.
  await page.goto("/login");
  await page.evaluate(
    ([key, value]) => window.localStorage.setItem(key, value),
    [STORAGE_KEY, JSON.stringify({ token: session.token, expiresAt: session.expires_at })] as const,
  );
  await page.goto(path);
  await expect(page.getByTestId("current-user")).toHaveText(accounts[role].username);
  return session;
}

export const test = base.extend<{ signIn: (role: Role, path?: string) => Promise<ApiSession> }>({
  signIn: async ({ page, request }, use) => {
    await use((role, path) => signInPage(page, request, role, path));
  },
});

export { expect };
