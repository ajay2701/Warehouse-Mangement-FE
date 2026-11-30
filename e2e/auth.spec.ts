/**
 * Login, logout and role access, through the real UI and API.
 * Where the UI hides something, the test also checks the API refuses it:
 * hiding a page is not the protection.
 */
import { ROLES } from "../config/e2e.ts";
import { accounts, API, apiStatus, expect, loginThroughForm, menuKeys, MENU, storedSession, test } from "./fixtures.ts";

test("the login page reaches the API (URL mapping and CORS)", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByTestId("api-status")).toHaveText("reachable");
});

test("a logged-out visitor is sent to the login page", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
});

for (const role of ROLES) {
  test(`${role} logs in through the form and sees only their pages`, async ({ page, request }) => {
    await page.goto("/login");
    await loginThroughForm(page, accounts[role]);

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("page-warehouse")).toBeVisible();
    await expect(page.getByTestId("current-user")).toHaveText(accounts[role].username);
    await expect(page.getByTestId("current-role")).toHaveText(role);
    expect(await menuKeys(page)).toEqual(MENU[role]);

    // The stored token is a real one: the API knows who it belongs to.
    const session = await storedSession(page);
    expect(session).not.toBeNull();
    const me = await request.get(`${API}/api/auth/me/`, {
      headers: { Authorization: `Token ${session!.token}` },
    });
    expect(me.status()).toBe(200);
    expect(await me.json()).toMatchObject({ username: accounts[role].username, role });
  });
}

test("a wrong password shows the API's error and logs nobody in", async ({ page }) => {
  await page.goto("/login");
  await loginThroughForm(page, { username: accounts.admin.username, password: `${accounts.admin.password}-wrong` });

  await expect(page.getByTestId("login-error")).toHaveText("Invalid username or password.");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  expect(await storedSession(page)).toBeNull();
});

test("an empty form is stopped before calling the API", async ({ page }) => {
  await page.goto("/login");
  let loginCalls = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/auth/login/")) loginCalls += 1;
  });
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByTestId("login-error")).toHaveText("Enter your username and password.");
  expect(loginCalls).toBe(0);
});

// Pages a role may not open: the UI says so and the API refuses the data.
const REFUSED = [
  { role: "technician", path: "/users", api: "/api/users/" },
  { role: "technician", path: "/dashboard", api: "/api/dashboard/" },
  { role: "auditor", path: "/users", api: "/api/users/" },
] as const;

for (const { role, path, api } of REFUSED) {
  test(`${role} is refused ${path} in the UI and ${api} by the API`, async ({ page, request, signIn }) => {
    const session = await signIn(role, path);
    await expect(page.getByTestId("not-allowed")).toBeVisible();
    expect(await apiStatus(request, api, session.token)).toBe(403);
  });
}

test("admin can open every page", async ({ page, signIn }) => {
  await signIn("admin");
  for (const key of MENU.admin) {
    await page.getByTestId(`nav-${key}`).click();
    await expect(page.getByTestId(`page-${key}`)).toBeVisible();
  }
  await expect(page.getByTestId("not-allowed")).toHaveCount(0);
});

test("a deep link survives logging in", async ({ page }) => {
  await page.goto("/dashboard?days=7");
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%3Fdays%3D7$/);
  await loginThroughForm(page, accounts.auditor);
  await expect(page).toHaveURL(/\/dashboard\?days=7$/);
  await expect(page.getByTestId("page-dashboard")).toBeVisible();
});

test("the login page never forwards to another site", async ({ page }) => {
  await page.goto("/login?next=//example.com/phish");
  const ourOrigin = new URL(page.url()).origin;
  await loginThroughForm(page, accounts.technician);
  await expect(page.getByTestId("page-warehouse")).toBeVisible();
  expect(new URL(page.url()).origin).toBe(ourOrigin);
  expect(new URL(page.url()).pathname).toBe("/");
});

test("logout ends the session in the browser and on the server", async ({ page, request, signIn }) => {
  const session = await signIn("auditor");
  await page.getByRole("button", { name: "Log out" }).click();

  await expect(page).toHaveURL(/\/login$/);
  expect(await storedSession(page)).toBeNull();
  await expect.poll(() => apiStatus(request, "/api/auth/me/", session.token)).toBe(401);

  // Back button / reload doesn't bring the session back.
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("a session the server no longer accepts returns to login with a notice", async ({ page, request, signIn }) => {
  const session = await signIn("technician", "/shuttle");
  // End the token on the server behind the UI's back (like an admin deactivating the user).
  const logout = await request.post(`${API}/api/auth/logout/`, {
    headers: { Authorization: `Token ${session.token}` },
  });
  expect(logout.status()).toBe(204);

  await page.reload();
  await expect(page).toHaveURL(/\/login\?next=%2Fshuttle$/);
  await expect(page.getByTestId("session-ended")).toBeVisible();
  expect(await storedSession(page)).toBeNull();
});
