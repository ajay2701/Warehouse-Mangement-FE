/**
 * User administration, checked against the API: what the admin does on the
 * page must change what that user can really do (log in, which capabilities).
 *
 * Users can't be deleted (by design), so every test user has a unique name
 * and a random throwaway password, never printed. They stay in the database.
 * (Technicians and auditors being refused, in the UI and by the API, is in
 * auth.spec.ts.)
 */
import { randomUUID } from "node:crypto";

import type { APIRequestContext, Locator, Page } from "@playwright/test";

import { STORAGE_KEY } from "../src/auth/tokenStore.ts";
import { accounts, API, apiLogin, expect, test } from "./fixtures.ts";

interface ApiUser {
  id: number;
  username: string;
  role: string;
  role_label: string;
  is_active: boolean;
}

const uniqueName = (what: string) => `e2e-${what}-${Date.now()}-${randomUUID().slice(0, 6)}`;
/** Long and random: passes every password rule, and isn't like any username. */
const newPassword = () => `Wh-${randomUUID()}`;
const auth = (token: string) => ({ Authorization: `Token ${token}` });

/** Status of a login attempt, through the API. */
async function loginStatus(request: APIRequestContext, username: string, password: string) {
  return (await request.post(`${API}/api/auth/login/`, { data: { username, password } })).status();
}

async function login(request: APIRequestContext, username: string, password: string): Promise<string> {
  const response = await request.post(`${API}/api/auth/login/`, { data: { username, password } });
  expect(response.status(), `login as the test user ${username}`).toBe(200);
  return ((await response.json()) as { token: string }).token;
}

async function me(request: APIRequestContext, token: string) {
  const response = await request.get(`${API}/api/auth/me/`, { headers: auth(token) });
  return { status: response.status(), body: response.ok() ? ((await response.json()) as { role: string; capabilities: Record<string, boolean> }) : null };
}

async function apiUsers(request: APIRequestContext, adminToken: string): Promise<ApiUser[]> {
  const response = await request.get(`${API}/api/users/`, { headers: auth(adminToken) });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { users: ApiUser[] }).users;
}

async function createViaApi(request: APIRequestContext, adminToken: string, role: string) {
  const username = uniqueName(role);
  const password = newPassword();
  const response = await request.post(`${API}/api/users/`, { headers: auth(adminToken), data: { username, password, role } });
  expect(response.status()).toBe(201);
  return { ...((await response.json()) as ApiUser), password };
}

const card = (page: Page, username: string) => page.locator(`[data-testid=user-card][data-username="${username}"]`);

async function chooseRole(page: Page, scope: Locator, label: string) {
  await scope.getByRole("combobox", { name: "Role" }).click();
  await page.getByRole("option", { name: label, exact: true }).click();
}

test("create, change role, deactivate: each one changes what that user can really do", async ({ page, request, signIn }) => {
  await signIn("admin", "/users");
  const username = uniqueName("flow");
  const password = newPassword();

  // Create, as a technician.
  await page.getByRole("button", { name: "Add user" }).click();
  const dialog = page.getByRole("dialog", { name: "Add user" });
  await dialog.getByLabel("Username").fill(username);
  await chooseRole(page, dialog, "Technician");
  await expect(dialog.getByText("Can do: loads and unloads pallets.")).toBeVisible();
  await dialog.getByRole("textbox", { name: "Password", exact: true }).fill(password);
  await dialog.getByLabel("Repeat password").fill(password);
  await dialog.getByRole("button", { name: "Add user" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("users-success")).toHaveText(`${username} has been added as Technician. They can log in now.`);
  const userCard = card(page, username);
  await expect(userCard.getByRole("combobox", { name: "Role" })).toHaveValue("Technician");
  await expect(userCard.getByTestId("user-status")).toHaveText("Active");
  await expect(userCard.getByTestId("user-last-login")).toHaveText("Never logged in");

  const token = await login(request, username, password);
  expect((await me(request, token)).body).toMatchObject({ role: "technician", capabilities: { operate_stock: true, view_dashboard: false, manage_users: false } });

  // Change role: applies to their very next request, same token.
  await chooseRole(page, userCard, "Auditor");
  await expect(page.getByTestId("users-success")).toHaveText(`${username} is now Auditor. This applies from their next action.`);
  await expect(userCard.getByRole("combobox", { name: "Role" })).toHaveValue("Auditor");
  expect((await me(request, token)).body).toMatchObject({ role: "auditor", capabilities: { operate_stock: false, view_dashboard: true, manage_users: false } });

  // Deactivate: asks first; then logged out at once and can't log in.
  await userCard.getByRole("button", { name: "Deactivate", exact: true }).click();
  await expect(userCard.getByTestId("deactivate-confirm")).toContainText("won't be able to log in");
  expect((await me(request, token)).status, "nothing happens before confirming").toBe(200);
  await userCard.getByRole("button", { name: `Deactivate ${username}` }).click();
  await expect(page.getByTestId("users-success")).toHaveText(`${username} can no longer log in and has been logged out everywhere.`);
  await expect(userCard.getByTestId("user-status")).toHaveText("Deactivated");
  await expect(userCard).toHaveAttribute("data-active", "false");
  expect((await me(request, token)).status, "their session ended").toBe(401);
  expect(await loginStatus(request, username, password), "they can't log in").toBe(401);

  // Reactivate: can log in again (a new session).
  await userCard.getByRole("button", { name: "Reactivate" }).click();
  await expect(page.getByTestId("users-success")).toHaveText(`${username} can log in again.`);
  await expect(userCard.getByTestId("user-status")).toHaveText("Active");
  expect(await loginStatus(request, username, password)).toBe(200);
});

test("the list is the API's: every user, with role and status", async ({ page, request, signIn }) => {
  const session = await signIn("admin", "/users");
  const users = await apiUsers(request, session.token);
  await expect(page.getByTestId("user-card")).toHaveCount(users.length);
  for (const u of users) {
    const c = card(page, u.username);
    await expect(c.getByTestId("user-name")).toHaveText(u.username);
    await expect(c.getByRole("combobox", { name: "Role" })).toHaveValue(u.role_label);
    await expect(c.getByTestId("user-status")).toHaveText(u.is_active ? "Active" : "Deactivated");
  }
});

test("your own account: marked You, role locked, no Deactivate; the API refuses too", async ({ page, request, signIn }) => {
  const session = await signIn("admin", "/users");
  const mine = card(page, accounts.admin.username);
  await expect(mine.getByText("You", { exact: true })).toBeVisible();
  await expect(mine.getByRole("combobox", { name: "Role" })).toBeDisabled();
  await expect(mine.getByText("You can't remove your own admin role.")).toBeVisible();
  await expect(mine.getByRole("button", { name: "Deactivate" })).toHaveCount(0);
  await expect(mine.getByRole("button", { name: "Change password" })).toBeVisible();
  // Another user's card does offer them.
  const other = card(page, accounts.technician.username);
  await expect(other.getByRole("combobox", { name: "Role" })).toBeEnabled();
  await expect(other.getByRole("button", { name: "Deactivate" })).toBeVisible();

  const myId = (await apiUsers(request, session.token)).find((u) => u.username === accounts.admin.username)!.id;
  for (const [changes, code] of [[{ is_active: false }, "self_deactivate"], [{ role: "auditor" }, "self_demote"]] as const) {
    const response = await request.patch(`${API}/api/users/${myId}/`, { headers: auth(session.token), data: changes });
    expect(response.status()).toBe(400);
    expect(((await response.json()) as { code: string }).code).toBe(code);
  }
});

test("add user: the browser checks what it can, the API's messages land on their input", async ({ page, signIn }) => {
  await signIn("admin", "/users");
  const sent: string[] = [];
  page.on("request", (r) => { if (r.method() === "POST" && r.url().includes("/api/users/")) sent.push(r.url()); });
  await page.getByRole("button", { name: "Add user" }).click();
  const dialog = page.getByRole("dialog", { name: "Add user" });
  const submit = dialog.getByRole("button", { name: "Add user" });

  // Empty, then passwords that differ: nothing is sent.
  await submit.click();
  await expect(dialog.getByLabel("Username")).toHaveAccessibleDescription("Username is required.");
  await expect(dialog.getByRole("combobox", { name: "Role" })).toHaveAccessibleDescription("Choose a role.");
  await expect(dialog.getByRole("textbox", { name: "Password", exact: true })).toHaveAccessibleDescription("Password is required.");
  await dialog.getByLabel("Username").fill(uniqueName("form"));
  await chooseRole(page, dialog, "Auditor");
  await dialog.getByRole("textbox", { name: "Password", exact: true }).fill(newPassword());
  await dialog.getByLabel("Repeat password").fill("something else");
  await submit.click();
  await expect(dialog.getByLabel("Repeat password")).toHaveAccessibleDescription("The two passwords are not the same.");
  expect(sent, "the browser's own checks send nothing").toEqual([]);

  // A weak password: the API lists every rule it fails, on the password input.
  await dialog.getByRole("textbox", { name: "Password", exact: true }).fill("12345");
  await dialog.getByLabel("Repeat password").fill("12345");
  await submit.click();
  const password = dialog.getByRole("textbox", { name: "Password", exact: true });
  await expect(password).toHaveAccessibleDescription(/too short/);
  await expect(password).toHaveAccessibleDescription(/too common/);
  await expect(password).toHaveAccessibleDescription(/entirely numeric/);
  expect(sent).toHaveLength(1);

  // An existing name in other letter case: the API says it's taken.
  await dialog.getByLabel("Username").fill(accounts.technician.username.toUpperCase());
  const strong = newPassword();
  await password.fill(strong);
  await dialog.getByLabel("Repeat password").fill(strong);
  await submit.click();
  await expect(dialog.getByLabel("Username")).toHaveAccessibleDescription("A user with that username already exists.");
  await expect(dialog).toBeVisible(); // nothing was created; the admin fixes it here
});

test("set someone's password: old one stops working, their sessions end, the new one works", async ({ page, request, signIn }) => {
  const session = await signIn("admin", "/users");
  const target = await createViaApi(request, session.token, "technician");
  const oldToken = await login(request, target.username, target.password);
  await page.reload();

  await card(page, target.username).getByRole("button", { name: "Set password" }).click();
  const dialog = page.getByRole("dialog", { name: `Set a password for ${target.username}` });
  await expect(dialog.getByLabel("Current password")).toHaveCount(0); // the admin doesn't know theirs
  const fresh = newPassword();
  await dialog.getByRole("textbox", { name: "New password", exact: true }).fill(fresh);
  await dialog.getByLabel("Repeat new password").fill(fresh);
  await dialog.getByRole("button", { name: "Set password" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("users-success")).toContainText(`${target.username}'s password has been set.`);

  expect((await me(request, oldToken)).status).toBe(401);
  expect(await loginStatus(request, target.username, target.password)).toBe(401);
  expect(await loginStatus(request, target.username, fresh)).toBe(200);
});

test("change your own password: needs the current one; then this browser is logged out and only the new one works", async ({ page, request }) => {
  // A throwaway second admin, so the demo admin's password is never changed.
  const admin = await apiLogin(request, "admin");
  const self = await createViaApi(request, admin.token, "admin");
  const session = await login(request, self.username, self.password);
  await page.goto("/login");
  await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [STORAGE_KEY, JSON.stringify({ token: session, expiresAt: new Date(Date.now() + 3_600_000).toISOString() })] as const);
  await page.goto("/users");
  await expect(page.getByTestId("current-user")).toHaveText(self.username);

  await card(page, self.username).getByRole("button", { name: "Change password" }).click();
  const dialog = page.getByRole("dialog", { name: "Change your password" });
  await expect(dialog).toContainText("this one included");
  const fresh = newPassword();
  await dialog.getByRole("textbox", { name: "New password", exact: true }).fill(fresh);
  await dialog.getByLabel("Repeat new password").fill(fresh);
  const submit = dialog.getByRole("button", { name: "Set password" });
  await submit.click();
  await expect(dialog.getByLabel("Current password")).toHaveAccessibleDescription("Enter your current password.");

  await dialog.getByLabel("Current password").fill("not my password");
  await submit.click();
  await expect(dialog.getByLabel("Current password")).toHaveAccessibleDescription("Enter your current password to change it.");
  await expect(page.getByTestId("current-user")).toHaveText(self.username); // still logged in

  await dialog.getByLabel("Current password").fill(self.password);
  await submit.click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  expect((await me(request, session)).status, "the old session ended").toBe(401);
  expect(await loginStatus(request, self.username, self.password)).toBe(401);
  expect(await loginStatus(request, self.username, fresh)).toBe(200);
});

test("a refused role change is shown on that user, and the role shown goes back", async ({ page, request, signIn }) => {
  const session = await signIn("admin", "/users");
  const target = await createViaApi(request, session.token, "technician");
  await page.reload();
  await page.route(`**/api/users/${target.id}/`, (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({ status: 403, json: { detail: "Only admins can manage users." } })
      : route.fallback(),
  );
  const c = card(page, target.username);
  await chooseRole(page, c, "Auditor");
  await expect(c.getByTestId("user-error")).toHaveText("Only admins can manage users.");
  await expect(c.getByRole("combobox", { name: "Role" })).toHaveValue("Technician");
  await expect(page.getByTestId("users-success")).toHaveCount(0);
  const stored = (await apiUsers(request, session.token)).find((u) => u.id === target.id)!;
  expect(stored.role).toBe("technician");
});

test("search by username or role", async ({ page, request, signIn }) => {
  const session = await signIn("admin", "/users");
  const users = await apiUsers(request, session.token);
  await page.getByLabel("Search").fill(accounts.auditor.username.toUpperCase());
  await expect(card(page, accounts.auditor.username)).toBeVisible();
  await expect(page.getByTestId("user-card")).toHaveCount(
    users.filter((u) => u.username.toLowerCase().includes(accounts.auditor.username.toLowerCase())).length,
  );
  await page.getByLabel("Search").fill("no user is called this");
  await expect(page.getByTestId("users-empty")).toHaveText('No user matches "no user is called this".');
});

test("API unreachable: a clear error and Try again, which recovers", async ({ page, signIn }) => {
  await page.route("**/api/users/", (route) => route.abort("connectionrefused"));
  await signIn("admin", "/users");
  await expect(page.getByTestId("users-error")).toContainText("Can't reach the server", { timeout: 15_000 });
  await page.unroute("**/api/users/");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("user-card").first()).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("cards fit the screen; the add form fills it", async ({ page, signIn }) => {
    await signIn("admin", "/users");
    const first = page.getByTestId("user-card").first();
    await expect(first).toBeVisible();
    const box = (await first.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    // No status word or username is cut short ("Acti…", "demo_a…"): nothing inside is clipped.
    const clipped = await page.locator("[data-testid=user-status], [data-testid=user-name]").evaluateAll((els) =>
      els.flatMap((el) => [el, ...el.querySelectorAll("*")]).filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
    );
    expect(clipped).toEqual([]);
    await page.getByRole("button", { name: "Add user" }).click();
    const form = page.getByTestId("create-user-form");
    await expect(form).toBeVisible();
    const f = (await form.boundingBox())!;
    expect(f.x + f.width).toBeLessThanOrEqual(375);
  });
});

