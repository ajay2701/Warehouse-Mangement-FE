/**
 * Shuttle page: every role sees exactly the values stored in the database
 * (compared with GET /api/shuttles/). Unusual answers (no shuttle, two, a
 * status the UI doesn't know, the API down) are served by interception.
 */
import type { Page } from "@playwright/test";

import { ROLES } from "../config/e2e.ts";
import { API, expect, test } from "./fixtures.ts";

interface ApiShuttle {
  id: number;
  identifier: string;
  status: string;
  status_label: string;
  battery_percent: number;
  updated_at: string;
}

const shuttle = (over: Partial<ApiShuttle>): ApiShuttle => ({
  id: 1, identifier: "SH-01", status: "IDLE", status_label: "Idle", battery_percent: 87, updated_at: "2026-11-29T10:00:00Z", ...over,
});
const serve = (page: Page, shuttles: ApiShuttle[]) =>
  page.route("**/api/shuttles/**", (route) => route.fulfill({ json: { warehouse: { id: 1, name: "Main", rows: 5, columns: 5 }, shuttles } }));

for (const role of ROLES) {
  test(`${role} sees the shuttle exactly as stored`, async ({ page, request, signIn }) => {
    const session = await signIn(role, "/shuttle");
    const response = await request.get(`${API}/api/shuttles/`, { headers: { Authorization: `Token ${session.token}` } });
    expect(response.status()).toBe(200);
    const { shuttles } = (await response.json()) as { shuttles: ApiShuttle[] };
    expect(shuttles.length, "the seed creates one shuttle").toBeGreaterThan(0);

    for (const s of shuttles) {
      const card = page.getByTestId(`shuttle-${s.identifier}`);
      await expect(card.getByTestId("shuttle-identifier")).toHaveText(s.identifier);
      await expect(card.getByTestId("shuttle-status")).toHaveText(s.status_label);
      await expect(card.getByTestId("shuttle-battery")).toContainText(`${s.battery_percent}%`);
      await expect(card.getByRole("progressbar", { name: "Battery" })).toHaveAttribute("aria-valuenow", String(s.battery_percent));
      await expect(card.locator("time")).toHaveAttribute("datetime", s.updated_at);
    }
    await expect(page.getByTestId("shuttle-identifier")).toHaveCount(shuttles.length); // one card per shuttle, no more
  });
}

test("battery and status are given in words, not only colour", async ({ page, signIn }) => {
  await serve(page, [
    shuttle({ id: 1, identifier: "SH-01", battery_percent: 12, status: "CHARGING", status_label: "Charging" }),
    shuttle({ id: 2, identifier: "SH-02", battery_percent: 35, status: "BUSY", status_label: "Busy" }),
    shuttle({ id: 3, identifier: "SH-03", battery_percent: 100, status: "MAINTENANCE", status_label: "Maintenance" }),
  ]);
  await signIn("technician", "/shuttle");
  await expect(page.getByRole("heading", { name: "Shuttles" })).toBeVisible();
  await expect(page.getByTestId("shuttle-SH-01").getByTestId("shuttle-battery")).toHaveText("12% (Low)");
  await expect(page.getByTestId("shuttle-SH-02").getByTestId("shuttle-battery")).toHaveText("35% (Medium)");
  await expect(page.getByTestId("shuttle-SH-03").getByTestId("shuttle-battery")).toHaveText("100% (Good)");
  // A status the UI has no colour for still shows the API's label.
  await expect(page.getByTestId("shuttle-SH-03").getByTestId("shuttle-status")).toHaveText("Maintenance");
});

test("no shuttle set up: says so instead of an empty page", async ({ page, signIn }) => {
  await serve(page, []);
  await signIn("auditor", "/shuttle");
  await expect(page.getByTestId("no-shuttles")).toHaveText("No shuttle is set up for warehouse Main.");
});

test("API unreachable: a clear error and Try again, which recovers", async ({ page, signIn }) => {
  await page.route("**/api/shuttles/**", (route) => route.abort("connectionrefused"));
  await signIn("admin", "/shuttle");
  // The first load and the client's two retries (about 1 s and 2 s apart) fail.
  await expect(page.getByTestId("shuttle-error")).toContainText("Can't reach the server", { timeout: 15_000 });

  await page.unroute("**/api/shuttles/**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("shuttle-identifier").first()).toBeVisible();
  await expect(page.getByTestId("shuttle-error")).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("the card fits the screen", async ({ page, signIn }) => {
    await signIn("technician", "/shuttle");
    const card = page.locator("[data-testid^=shuttle-]").filter({ has: page.getByTestId("shuttle-identifier") }).first();
    await expect(card).toBeVisible();
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  });
});
