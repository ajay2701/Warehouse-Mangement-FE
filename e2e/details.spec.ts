/**
 * Selecting a cell shows its details. Values are compared with the API's
 * answer at that moment, not with fixed seed data.
 */
import type { APIRequestContext } from "@playwright/test";

import { API, apiLogin, expect, test } from "./fixtures.ts";

interface ApiPallet {
  id: number;
  pallet_number: string;
  barcode: string;
  product_name: string;
  quantity: number;
  loaded_at: string;
  loaded_by: string | null;
}
interface ApiCell {
  code: string;
  state: "transfer_point" | "occupied" | "free";
  pallet: ApiPallet | null;
}

async function apiCells(request: APIRequestContext, token: string): Promise<ApiCell[]> {
  const response = await request.get(`${API}/api/locations/`, { headers: { Authorization: `Token ${token}` } });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { cells: ApiCell[] }).cells;
}

const cellButton = (page: import("@playwright/test").Page, code: string) =>
  page.getByTestId(`cell-${code}`).getByRole("button");

test("selecting an occupied cell shows its pallet exactly as the API has it", async ({ page, request, signIn }) => {
  const session = await signIn("auditor");
  const cell = (await apiCells(request, session.token)).find((c) => c.state === "occupied");
  test.skip(!cell, "needs an occupied cell (the seed provides several)");
  const pallet = cell!.pallet!;

  await cellButton(page, cell!.code).click();
  const dialog = page.getByRole("dialog", { name: `Location ${cell!.code}` });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("cell-details-state")).toHaveText("Occupied");
  await expect(dialog.getByTestId("detail-pallet_number")).toHaveText(pallet.pallet_number);
  await expect(dialog.getByTestId("detail-barcode")).toHaveText(pallet.barcode);
  await expect(dialog.getByTestId("detail-product_name")).toHaveText(pallet.product_name);
  await expect(dialog.getByTestId("detail-quantity")).toHaveText(String(pallet.quantity));
  await expect(dialog.getByTestId("detail-loaded_by")).toHaveText(pallet.loaded_by ?? "Unknown");
  await expect(dialog.getByTestId("detail-loaded_at").locator("time")).toHaveAttribute("datetime", pallet.loaded_at);
  await expect(page.getByTestId(`cell-${cell!.code}`)).toHaveAttribute("data-selected", "true");
});

test("a free cell and the transfer point say what they are", async ({ page, request, signIn }) => {
  const session = await signIn("technician");
  const free = (await apiCells(request, session.token)).find((c) => c.state === "free");
  test.skip(!free, "needs a free cell");

  await cellButton(page, free!.code).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByTestId("cell-details-state")).toHaveText("Free");
  await expect(dialog.getByTestId("cell-free-info")).toHaveText("This storage location is free.");
  await expect(dialog.getByTestId("pallet-details")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await cellButton(page, "A1").click();
  await expect(page.getByRole("dialog", { name: "Location A1" }).getByTestId("cell-transfer-info")).toContainText("Nothing is stored at A1");
});

test("works by keyboard: Enter opens, Escape closes, focus returns to the cell", async ({ page, signIn }) => {
  await signIn("auditor");
  const b1 = cellButton(page, "B1");
  await b1.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Location B1" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(b1).toBeFocused();

  // Tab moves between cells (they are real buttons).
  await page.keyboard.press("Tab");
  await expect(cellButton(page, "C1")).toBeFocused();
});

test("the selection is in the URL: links open it, Back closes it", async ({ page, signIn }) => {
  await signIn("auditor");
  // Arrive at the map from another page, so Back has somewhere else to go.
  await page.getByTestId("nav-shuttle").click();
  await page.getByTestId("nav-warehouse").click();
  await cellButton(page, "B1").click();
  await expect(page).toHaveURL(/\?cell=B1$/);
  // Opening added its own history entry: Back closes the details and stays on the map.
  await page.goBack();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("warehouse-map")).toBeVisible();
  // ...and closing with Escape doesn't leave an extra entry behind: Back now goes to the shuttle page.
  await cellButton(page, "B1").click();
  await expect(page.getByRole("dialog", { name: "Location B1" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/shuttle$/);

  await page.goto("/?cell=c2"); // any case, like the API
  await expect(page.getByRole("dialog", { name: "Location C2" })).toBeVisible();
  await page.getByRole("button", { name: "Close details" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/?cell=Z99");
  await expect(page.getByRole("dialog").getByTestId("cell-missing")).toHaveText("There is no location Z99 on this map.");
});

test("if another session unloads the pallet while its details are open, the panel says so", async ({ page, request, signIn }) => {
  await signIn("auditor");
  const technician = await apiLogin(request, "technician");
  const headers = { Authorization: `Token ${technician.token}` };
  const target = (await apiCells(request, technician.token)).find((c) => c.state === "free");
  test.skip(!target, "needs a free cell");

  const stamp = Date.now();
  const load = await request.post(`${API}/api/pallets/`, {
    headers,
    data: { location: target!.code, pallet_number: `E2E-${stamp}`, barcode: `E2E${stamp}`, product_name: "E2E test", quantity: 1 },
  });
  expect(load.status()).toBe(201);
  const pallet = (await load.json()) as { id: number };
  let unloaded = false;
  try {
    const cell = page.getByTestId(`cell-${target!.code}`);
    await expect(cell).toHaveAttribute("data-state", "occupied", { timeout: 5_000 });
    await cell.getByRole("button").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByTestId("detail-pallet_number")).toHaveText(`E2E-${stamp}`);

    const unload = await request.post(`${API}/api/pallets/${pallet.id}/unload/`, { headers });
    expect(unload.status()).toBe(200);
    unloaded = true;

    await expect(dialog.getByTestId("cell-changed")).toHaveText(
      `Pallet E2E-${stamp} was unloaded from here in another session.`,
      { timeout: 5_000 },
    );
    await expect(dialog.getByTestId("cell-details-state")).toHaveText("Free");
    await expect(dialog.getByTestId("pallet-details")).toHaveCount(0);
  } finally {
    if (!unloaded) await request.post(`${API}/api/pallets/${pallet.id}/unload/`, { headers }); // leave the stock as it was
  }
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("details open from the bottom and fit the screen", async ({ page, request, signIn }) => {
    const session = await signIn("technician");
    const cell = (await apiCells(request, session.token)).find((c) => c.state === "occupied");
    test.skip(!cell, "needs an occupied cell");

    await cellButton(page, cell!.code).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByTestId("detail-pallet_number")).toHaveText(cell!.pallet!.pallet_number);
    // The drawer slides up; measure once it has arrived.
    await expect.poll(async () => { const b = (await dialog.boundingBox())!; return b.y + b.height; }).toBeLessThanOrEqual(667 + 1);
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(375);
    expect(box.y + box.height).toBeLessThanOrEqual(667 + 1);
    expect(box.y).toBeGreaterThan(667 / 4); // from the bottom: the map stays visible above it
    await expect(dialog.getByTestId("detail-loaded_by")).toBeInViewport();
    // Only as tall as its content: no large empty area under the last thing in it
    // (the details, plus the Unload button for roles that may unload).
    const content = (await dialog.locator(".mantine-Drawer-body > *").last().boundingBox())!;
    expect(box.y + box.height - (content.y + content.height)).toBeLessThan(48);
  });
});
