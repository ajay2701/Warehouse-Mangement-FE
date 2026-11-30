/**
 * Load and unload through the UI, checked against the API.
 *
 * Every test that changes stock puts it back (in `finally`), so the suite
 * can run again on the same database. Pallet numbers carry a timestamp, so
 * runs never collide.
 */
import type { APIRequestContext, Page } from "@playwright/test";

import { accounts, API, apiLogin, expect, test } from "./fixtures.ts";

interface ApiCell {
  code: string;
  state: "transfer_point" | "occupied" | "free";
  pallet: { id: number; pallet_number: string; barcode: string; product_name: string; quantity: number; loaded_by: string | null } | null;
}

const auth = (token: string) => ({ Authorization: `Token ${token}` });

async function apiCells(request: APIRequestContext, token: string): Promise<ApiCell[]> {
  const response = await request.get(`${API}/api/locations/`, { headers: auth(token) });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { cells: ApiCell[] }).cells;
}

async function freeCell(request: APIRequestContext, token: string): Promise<string> {
  const cell = (await apiCells(request, token)).find((c) => c.state === "free");
  expect(cell, "the seeded warehouse has free cells").toBeTruthy();
  return cell!.code;
}

function uniqueNumber(tag: string) {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  return { pallet_number: `E2E-${tag}-${stamp}`, barcode: `E2E${tag}${stamp}` };
}

async function apiLoad(request: APIRequestContext, token: string, location: string, tag: string) {
  const ids = uniqueNumber(tag);
  const response = await request.post(`${API}/api/pallets/`, {
    headers: auth(token),
    data: { location, ...ids, product_name: "E2E test", quantity: 1 },
  });
  expect(response.status()).toBe(201);
  return (await response.json()) as { id: number; pallet_number: string };
}

/** Unload a pallet by number if it's still in stock (test cleanup). */
async function cleanUp(request: APIRequestContext, token: string, palletNumber: string) {
  const cell = (await apiCells(request, token)).find((c) => c.pallet?.pallet_number === palletNumber);
  if (cell) await request.post(`${API}/api/pallets/${cell.pallet!.id}/unload/`, { headers: auth(token) });
}

async function fillLoadForm(page: Page, values: { pallet_number: string; barcode: string; product_name: string; quantity: string }) {
  const dialog = page.getByRole("dialog", { name: "Load pallet" });
  await dialog.getByLabel("Pallet number").fill(values.pallet_number);
  await dialog.getByLabel("Barcode").fill(values.barcode);
  await dialog.getByLabel("Item / product name").fill(values.product_name);
  await dialog.getByLabel("Quantity").fill(values.quantity);
}

async function chooseLocation(page: Page, code: string) {
  await page.getByRole("dialog", { name: "Load pallet" }).getByLabel("Destination location").click();
  await page.getByRole("option", { name: code, exact: true }).click();
}

/**
 * Make the page report itself hidden (as when the user switches tabs). The
 * map stops polling then, so any refresh seen afterwards came from the app
 * explicitly asking for one, not from the timer.
 */
async function hideTab(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

const loadButton = (page: Page) => page.getByRole("dialog", { name: "Load pallet" }).getByRole("button", { name: "Load pallet" });
const fieldError = (page: Page, label: string) =>
  page.getByRole("dialog", { name: "Load pallet" }).getByLabel(label).locator("xpath=ancestor::div[contains(@class,'mantine-InputWrapper-root')][1]").locator(".mantine-InputWrapper-error");

test("a technician loads a pallet: success message, map, counts and API all agree", async ({ page, request, signIn }) => {
  const session = await signIn("technician");
  const target = await freeCell(request, session.token);
  const ids = uniqueNumber("load");
  const occupiedBefore = Number(await page.getByTestId("count-occupied").textContent());
  try {
    await page.getByRole("button", { name: "Load pallet" }).click();
    await fillLoadForm(page, { ...ids, product_name: "Hex nuts M6", quantity: "40" });
    await chooseLocation(page, target);
    await hideTab(page); // no polling from here on: only the refresh after loading can update the map
    await loadButton(page).click();

    await expect(page.getByTestId("stock-success")).toHaveText(`Pallet ${ids.pallet_number} was loaded into ${target}.`);
    await expect(page.getByRole("dialog", { name: "Load pallet" })).toBeHidden();
    // Refreshed right after the request, not at the next poll.
    await expect(page.getByTestId(`cell-${target}`)).toHaveAttribute("data-state", "occupied", { timeout: 2_000 });
    await expect(page.getByTestId("count-occupied")).toHaveText(String(occupiedBefore + 1));

    const stored = (await apiCells(request, session.token)).find((c) => c.code === target)!;
    expect(stored.pallet).toMatchObject({ ...ids, product_name: "Hex nuts M6", quantity: 40, loaded_by: accounts.technician.username });
  } finally {
    await cleanUp(request, session.token, ids.pallet_number);
  }
});

test("a technician unloads through the details panel, after confirming", async ({ page, request, signIn }) => {
  const session = await signIn("technician");
  const target = await freeCell(request, session.token);
  const pallet = await apiLoad(request, session.token, target, "unload");
  try {
    const cell = page.getByTestId(`cell-${target}`);
    await expect(cell).toHaveAttribute("data-state", "occupied", { timeout: 5_000 });
    await cell.getByRole("button").click();
    const panel = page.getByRole("dialog", { name: `Location ${target}` });

    // Cancel first: nothing happens.
    await panel.getByRole("button", { name: "Unload", exact: true }).click();
    await expect(panel.getByTestId("unload-confirm")).toContainText(`Unload pallet ${pallet.pallet_number} from ${target}?`);
    await panel.getByRole("button", { name: "Cancel" }).click();
    await expect(panel.getByTestId("unload-confirm")).toHaveCount(0);
    expect((await apiCells(request, session.token)).find((c) => c.code === target)!.state).toBe("occupied");

    await panel.getByRole("button", { name: "Unload", exact: true }).click();
    await panel.getByRole("button", { name: "Unload pallet" }).click();

    await expect(page.getByTestId("stock-success")).toHaveText(`Pallet ${pallet.pallet_number} was unloaded from ${target} and returned to A1.`);
    await expect(panel).toBeHidden();
    await expect(cell).toHaveAttribute("data-state", "free", { timeout: 2_000 });
    expect((await apiCells(request, session.token)).find((c) => c.code === target)!.state).toBe("free");

    // Reopening the cell doesn't claim "another session" unloaded it: we did.
    await cell.getByRole("button").click();
    await expect(page.getByRole("dialog", { name: `Location ${target}` }).getByTestId("cell-free-info")).toBeVisible();
    await expect(page.getByTestId("cell-changed")).toHaveCount(0);
  } finally {
    await cleanUp(request, session.token, pallet.pallet_number);
  }
});

test("'Load a pallet here' on a free cell pre-selects it", async ({ page, request, signIn }) => {
  const session = await signIn("admin");
  const target = await freeCell(request, session.token);
  await page.getByTestId(`cell-${target}`).getByRole("button").click();
  await page.getByRole("button", { name: "Load a pallet here" }).click();
  const dialog = page.getByRole("dialog", { name: "Load pallet" });
  await expect(dialog.getByLabel("Destination location")).toHaveValue(target);
  await expect(page.getByRole("dialog", { name: `Location ${target}` })).toBeHidden();
});

test("the form checks what it can before sending anything", async ({ page, signIn }) => {
  await signIn("technician");
  let posts = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/api/pallets/")) posts += 1;
  });
  await page.getByRole("button", { name: "Load pallet" }).click();
  await loadButton(page).click();
  for (const [label, message] of [
    ["Pallet number", "Pallet number is required."],
    ["Barcode", "Barcode is required."],
    ["Item / product name", "Item / product name is required."],
    ["Quantity", "Quantity is required."],
    ["Destination location", "Destination location is required."],
  ]) {
    await expect(fieldError(page, label!)).toHaveText(message!);
  }
  await page.getByRole("dialog", { name: "Load pallet" }).getByLabel("Quantity").fill("1.5");
  await loadButton(page).click();
  await expect(fieldError(page, "Quantity")).toHaveText("Quantity must be a whole number.");
  expect(posts).toBe(0);
});

test("API refusals are shown on the field they are about", async ({ page, request, signIn }) => {
  const session = await signIn("technician");
  const cells = await apiCells(request, session.token);
  const existing = cells.find((c) => c.pallet)!.pallet!;
  const target = cells.find((c) => c.state === "free")!.code;

  await page.getByRole("button", { name: "Load pallet" }).click();
  // Same pallet number as one already in stock: only the API can know.
  await fillLoadForm(page, { pallet_number: existing.pallet_number, barcode: `E2E-dup-${Date.now()}`, product_name: "x", quantity: "1" });
  await chooseLocation(page, target);
  const [response] = await Promise.all([page.waitForResponse((r) => r.url().includes("/api/pallets/")), loadButton(page).click()]);
  expect(response.status()).toBe(409);
  const body = (await response.json()) as { detail: string };
  await expect(fieldError(page, "Pallet number")).toHaveText(body.detail);

  // A quantity beyond the largest the API stores: its limit, its message.
  await page.getByRole("dialog", { name: "Load pallet" }).getByLabel("Pallet number").fill(`E2E-big-${Date.now()}`);
  await page.getByRole("dialog", { name: "Load pallet" }).getByLabel("Quantity").fill("99999999999");
  const [big] = await Promise.all([page.waitForResponse((r) => r.url().includes("/api/pallets/")), loadButton(page).click()]);
  expect(big.status()).toBe(400);
  await expect(fieldError(page, "Quantity")).toHaveText(((await big.json()) as { detail: string }).detail);
  expect((await apiCells(request, session.token)).find((c) => c.code === target)!.state).toBe("free");
});

test("a stale map: the cell was taken meanwhile, the API refuses with 409 and the map catches up", async ({ page, request, signIn }) => {
  const session = await signIn("technician");
  const target = await freeCell(request, session.token);
  // Freeze this browser's map at the current state.
  const snapshot = await (await request.get(`${API}/api/locations/`, { headers: auth(session.token) })).json();
  await page.route("**/api/locations/**", (route) => route.fulfill({ json: snapshot }));

  const other = await apiLoad(request, (await apiLogin(request, "admin")).token, target, "rival"); // another session takes it
  const ids = uniqueNumber("stale");
  try {
    await page.getByRole("button", { name: "Load pallet" }).click();
    await fillLoadForm(page, { ...ids, product_name: "x", quantity: "1" });
    await chooseLocation(page, target); // still free on this browser's (stale) map
    const [response] = await Promise.all([page.waitForResponse((r) => r.url().includes("/api/pallets/")), loadButton(page).click()]);
    expect(response.status()).toBe(409);
    await expect(fieldError(page, "Destination location")).toContainText(`${target} is already occupied`);

    await page.unroute("**/api/locations/**"); // the real map again
    await expect(page.getByTestId(`cell-${target}`)).toHaveAttribute("data-state", "occupied", { timeout: 5_000 });
  } finally {
    await cleanUp(request, session.token, other.pallet_number);
    await cleanUp(request, session.token, ids.pallet_number);
  }
});

test("if the chosen cell is taken while the form is open, the field says so before sending", async ({ page, request, signIn }) => {
  const session = await signIn("technician");
  const target = await freeCell(request, session.token);
  await page.getByRole("button", { name: "Load pallet" }).click();
  await chooseLocation(page, target);
  const other = await apiLoad(request, session.token, target, "taken");
  try {
    await expect(fieldError(page, "Destination location")).toHaveText(`${target} is no longer free. Choose another location.`, { timeout: 5_000 });
  } finally {
    await cleanUp(request, session.token, other.pallet_number);
  }
});

test("unloading a pallet that another session already unloaded shows why it failed", async ({ page, request, signIn }) => {
  const session = await signIn("technician");
  const target = await freeCell(request, session.token);
  const pallet = await apiLoad(request, session.token, target, "gone");
  try {
    await expect(page.getByTestId(`cell-${target}`)).toHaveAttribute("data-state", "occupied", { timeout: 5_000 });
    const snapshot = await (await request.get(`${API}/api/locations/`, { headers: auth(session.token) })).json();
    await page.route("**/api/locations/**", (route) => route.fulfill({ json: snapshot })); // this browser doesn't see the change
    await request.post(`${API}/api/pallets/${pallet.id}/unload/`, { headers: auth(session.token) });

    await page.getByTestId(`cell-${target}`).getByRole("button").click();
    await page.getByRole("button", { name: "Unload", exact: true }).click();
    const [response] = await Promise.all([page.waitForResponse((r) => r.url().includes("/unload/")), page.getByRole("button", { name: "Unload pallet" }).click()]);
    expect(response.status()).toBe(409);
    await expect(page.getByTestId("unload-error")).toHaveText(((await response.json()) as { detail: string }).detail);
  } finally {
    await cleanUp(request, session.token, pallet.pallet_number);
  }
});

test("an auditor sees no Load or Unload, and the API refuses both", async ({ page, request, signIn }) => {
  const session = await signIn("auditor");
  const cells = await apiCells(request, session.token);
  const occupied = cells.find((c) => c.state === "occupied")!;
  const free = cells.find((c) => c.state === "free")!;

  await expect(page.getByRole("button", { name: "Load pallet" })).toHaveCount(0);
  await page.getByTestId(`cell-${occupied.code}`).getByRole("button").click();
  await expect(page.getByTestId("pallet-details")).toBeVisible();
  await expect(page.getByRole("button", { name: "Unload", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByTestId(`cell-${free.code}`).getByRole("button").click();
  await expect(page.getByTestId("cell-free-info")).toBeVisible();
  await expect(page.getByRole("button", { name: "Load a pallet here" })).toHaveCount(0);

  const load = await request.post(`${API}/api/pallets/`, {
    headers: auth(session.token),
    data: { location: free.code, ...uniqueNumber("auditor"), product_name: "x", quantity: 1 },
  });
  expect(load.status()).toBe(403);
  expect((await request.post(`${API}/api/pallets/${occupied.pallet!.id}/unload/`, { headers: auth(session.token) })).status()).toBe(403);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("the load form fills the screen and works", async ({ page, request, signIn }) => {
    const session = await signIn("technician");
    const target = await freeCell(request, session.token);
    const ids = uniqueNumber("phone");
    try {
      await page.getByRole("button", { name: "Load pallet" }).click();
      const dialog = page.getByRole("dialog", { name: "Load pallet" });
      const box = (await dialog.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(375 + 1);
      await fillLoadForm(page, { ...ids, product_name: "x", quantity: "2" });
      await chooseLocation(page, target);
      await loadButton(page).scrollIntoViewIfNeeded();
      await loadButton(page).click();
      await expect(page.getByTestId("stock-success")).toContainText(ids.pallet_number);
    } finally {
      await cleanUp(request, session.token, ids.pallet_number);
    }
  });
});

test("a hidden tab stops polling the map, and catches up when shown again", async ({ page, signIn }) => {
  await signIn("auditor");
  await expect(page.getByTestId("warehouse-map")).toBeVisible();
  let mapRequests = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/locations/")) mapRequests += 1;
  });
  await hideTab(page);
  await page.waitForTimeout(7_000); // more than two polling intervals
  expect(mapRequests).toBe(0);

  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => mapRequests, { timeout: 5_000 }).toBeGreaterThan(0);
});
