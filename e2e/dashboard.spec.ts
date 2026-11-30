/**
 * Auditor dashboard, compared with GET /api/dashboard/ at that moment.
 *
 * The seed's exact history isn't asserted: it's relative to the day it was
 * seeded, so the same database checked tomorrow shows other days. What is
 * asserted holds on any day: the page shows exactly the API's numbers, today's
 * point equals the live map, and a load really moves today's point.
 * (Technicians being refused, in the UI and by the API, is in auth.spec.ts.)
 */
import type { APIRequestContext } from "@playwright/test";

import { API, apiLogin, expect, test } from "./fixtures.ts";

interface ApiDashboard {
  current: { capacity: number; occupied: number; free: number; occupancy_percent: number };
  history: { date: string; capacity: number; occupied: number; free: number }[];
  activity: { loads: number; unloads: number };
  pallets: { pallet_number: string; location: string; quantity: number; loaded_by: string | null }[];
}

async function apiDashboard(request: APIRequestContext, token: string): Promise<ApiDashboard> {
  const response = await request.get(`${API}/api/dashboard/`, { headers: { Authorization: `Token ${token}` } });
  expect(response.status()).toBe(200);
  return (await response.json()) as ApiDashboard;
}

test("every number on the page is the API's: counts, activity, each day, each pallet", async ({ page, request, signIn }) => {
  const session = await signIn("auditor", "/dashboard");
  const api = await apiDashboard(request, session.token);

  await expect(page.getByTestId("dash-capacity")).toHaveText(String(api.current.capacity));
  await expect(page.getByTestId("dash-occupied")).toHaveText(String(api.current.occupied));
  await expect(page.getByTestId("dash-free")).toHaveText(String(api.current.free));
  await expect(page.getByText(`${api.current.occupancy_percent}% full`)).toBeVisible();
  await expect(page.getByTestId("dash-loads")).toHaveText(String(api.activity.loads));
  await expect(page.getByTestId("dash-unloads")).toHaveText(String(api.activity.unloads));

  const table = page.getByTestId("history-table");
  await expect(table.locator("tbody tr")).toHaveCount(api.history.length);
  for (const day of api.history) {
    const row = table.locator(`tr[data-date="${day.date}"]`);
    await expect(row.locator("[data-col=occupied]")).toHaveText(String(day.occupied));
    await expect(row.locator("[data-col=free]")).toHaveText(String(day.free));
    await expect(row.locator("[data-col=capacity]")).toHaveText(String(day.capacity));
  }
  await expect(table.locator("tbody tr").last()).toContainText("Today");

  const stock = page.getByTestId("stock-table");
  await expect(stock.locator("tbody tr")).toHaveCount(api.pallets.length);
  for (const p of api.pallets) {
    const row = stock.locator(`tr[data-pallet="${p.pallet_number}"]`);
    await expect(row).toContainText(p.location);
    await expect(row).toContainText(String(p.quantity));
    await expect(row).toContainText(p.loaded_by ?? "Unknown");
  }
});

test("the chart draws one occupied and one free bar per day, and says how a day is measured", async ({ page, request, signIn }) => {
  const session = await signIn("admin", "/dashboard");
  const api = await apiDashboard(request, session.token);
  const chart = page.getByTestId("history-chart");
  await expect(chart.locator(".recharts-bar-rectangle")).toHaveCount(api.history.length * 2);
  await expect(chart.getByText("Occupied")).toBeVisible(); // legend
  await expect(chart.getByText("Free")).toBeVisible();
  await expect(page.getByTestId("history-definition")).toContainText("at the end of that day");
  await expect(page.getByTestId("history-definition")).toContainText("Today's bar is measured now");
});

test("today's point is the live map: same occupied count as the warehouse page", async ({ page, request, signIn }) => {
  const session = await signIn("auditor", "/dashboard");
  const api = await apiDashboard(request, session.token);
  const today = api.history.at(-1)!;
  await expect(page.getByTestId("history-table").locator(`tr[data-date="${today.date}"] [data-col=occupied]`)).toHaveText(String(today.occupied));

  await page.getByTestId("nav-warehouse").click();
  await expect(page.getByTestId("count-occupied")).toHaveText(String(today.occupied));
  await expect(page.getByTestId("count-free")).toHaveText(String(today.free));
});

test("a load moves today's point and the load count; undone afterwards", async ({ page, request, signIn }) => {
  const session = await signIn("auditor", "/dashboard");
  const before = await apiDashboard(request, session.token);
  const today = before.history.at(-1)!;
  const technician = await apiLogin(request, "technician");
  const headers = { Authorization: `Token ${technician.token}` };
  const cells = ((await (await request.get(`${API}/api/locations/`, { headers })).json()) as { cells: { code: string; state: string }[] }).cells;
  const target = cells.find((c) => c.state === "free")!.code;
  const stamp = Date.now();
  const load = await request.post(`${API}/api/pallets/`, {
    headers,
    data: { location: target, pallet_number: `E2E-DASH-${stamp}`, barcode: `E2EDASH${stamp}`, product_name: "Dashboard test", quantity: 1 },
  });
  expect(load.status()).toBe(201);
  const pallet = (await load.json()) as { id: number };
  try {
    await page.reload();
    const todayRow = page.getByTestId("history-table").locator(`tr[data-date="${today.date}"]`);
    await expect(todayRow.locator("[data-col=occupied]")).toHaveText(String(today.occupied + 1));
    await expect(page.getByTestId("dash-loads")).toHaveText(String(before.activity.loads + 1));
    await expect(page.getByTestId("stock-table").locator(`tr[data-pallet="E2E-DASH-${stamp}"]`)).toContainText(target);
  } finally {
    expect((await request.post(`${API}/api/pallets/${pallet.id}/unload/`, { headers })).status()).toBe(200);
  }
  await page.reload();
  await expect(page.getByTestId("history-table").locator(`tr[data-date="${today.date}"] [data-col=occupied]`)).toHaveText(String(today.occupied));
  await expect(page.getByTestId("dash-unloads")).toHaveText(String(before.activity.unloads + 1));
});

test("the stock table can be searched", async ({ page, request, signIn }) => {
  const session = await signIn("auditor", "/dashboard");
  const api = await apiDashboard(request, session.token);
  const target = api.pallets[0]!;
  await page.getByLabel("Search").fill(target.pallet_number.toLowerCase());
  await expect(page.getByTestId("stock-table").locator("tbody tr")).toHaveCount(
    api.pallets.filter((p) => p.pallet_number.toLowerCase().includes(target.pallet_number.toLowerCase())).length,
  );
  await expect(page.getByTestId("stock-table").locator(`tr[data-pallet="${target.pallet_number}"]`)).toBeVisible();
  await page.getByLabel("Search").fill("no pallet is called this");
  await expect(page.getByTestId("stock-empty")).toHaveText('No pallet matches "no pallet is called this".');
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("everything fits; wide tables scroll inside themselves", async ({ page, signIn }) => {
    await signIn("auditor", "/dashboard");
    await expect(page.getByTestId("stock-table")).toBeVisible();
    await expect(page.getByTestId("history-chart")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    // The day table is small enough to show whole: its last column ends on the screen.
    const capacity = (await page.getByTestId("history-table").getByRole("columnheader", { name: "Capacity" }).boundingBox())!;
    expect(capacity.x + capacity.width).toBeLessThanOrEqual(375);
    // Codes aren't broken over two lines.
    const cell = page.getByTestId("stock-table").locator("tbody tr").first().locator("td").nth(1);
    const lineHeight = await cell.evaluate((td) => parseFloat(getComputedStyle(td).lineHeight));
    const text = await cell.evaluate((td) => { const r = document.createRange(); r.selectNodeContents(td); return r.getBoundingClientRect().height; });
    expect(text).toBeLessThan(lineHeight * 1.5);
  });
});
