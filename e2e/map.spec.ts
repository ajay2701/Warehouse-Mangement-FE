/**
 * Warehouse map, compared against the API's own answer, never against a
 * hardcoded 5×5: the grid, counts and every cell's state must match what
 * GET /api/locations/ says at that moment.
 *
 * The "another session" test loads a pallet through the API and unloads it
 * again (also when the test fails), so the stock is the same afterwards.
 */
import type { APIRequestContext, Page } from "@playwright/test";

import { accounts, API, apiLogin, expect, loginThroughForm, test } from "./fixtures.ts";

interface ApiCell {
  code: string;
  state: "transfer_point" | "occupied" | "free";
  pallet: { pallet_number: string } | null;
}
interface ApiMap {
  warehouse: { rows: number; columns: number };
  summary: { storage_total: number; occupied: number; free: number };
  cells: ApiCell[];
}

async function apiMap(request: APIRequestContext, token: string): Promise<ApiMap> {
  const response = await request.get(`${API}/api/locations/`, { headers: { Authorization: `Token ${token}` } });
  expect(response.status()).toBe(200);
  return (await response.json()) as ApiMap;
}

/** Each drawn cell's state, read from the page. */
async function drawnStates(page: Page): Promise<Record<string, string>> {
  return page.locator("[data-testid^=cell-][data-state]").evaluateAll((els) =>
    Object.fromEntries(els.map((e) => [(e as HTMLElement).dataset.testid!.slice(5), (e as HTMLElement).dataset.state!])),
  );
}

test("the grid has exactly the API's rows × columns, and every cell's state matches", async ({ page, request, signIn }) => {
  const session = await signIn("auditor");
  const map = await apiMap(request, session.token);
  const grid = page.getByTestId("warehouse-map");
  await expect(grid).toBeVisible();

  const { rows, columns } = map.warehouse;
  await expect(grid).toHaveAttribute("data-rows", String(rows));
  await expect(grid).toHaveAttribute("data-columns", String(columns));
  await expect(grid.locator("thead th")).toHaveCount(columns);
  await expect(grid.locator("tbody th")).toHaveCount(rows);
  await expect(grid.locator("tbody td")).toHaveCount(rows * columns); // cells + gaps fill the grid

  const expected = Object.fromEntries(map.cells.map((c) => [c.code, c.state]));
  expect(await drawnStates(page)).toEqual(expected);

  await expect(page.getByTestId("count-total")).toHaveText(String(map.summary.storage_total));
  await expect(page.getByTestId("count-occupied")).toHaveText(String(map.summary.occupied));
  await expect(page.getByTestId("count-free")).toHaveText(String(map.summary.free));
});

test("colour is never the only signal: legend and every cell say their state in words", async ({ page, request, signIn }) => {
  const session = await signIn("technician");
  const map = await apiMap(request, session.token);

  const legend = page.getByTestId("map-legend");
  await expect(legend.getByTestId("legend-free")).toHaveText("Free");
  await expect(legend.getByTestId("legend-occupied")).toHaveText("Occupied");
  await expect(legend.getByTestId("legend-transfer_point")).toHaveText("Transfer point");

  const word = { free: "Free", occupied: "Occupied", transfer_point: "Transfer" } as const;
  for (const cell of map.cells) {
    const drawn = page.getByTestId(`cell-${cell.code}`);
    await expect(drawn).toContainText(cell.code);
    await expect(drawn).toContainText(word[cell.state]);
    if (cell.pallet) await expect(drawn).toContainText(cell.pallet.pallet_number);
  }
});

test("free and occupied are green and red; A1 is set apart from both", async ({ page, request, signIn }) => {
  const session = await signIn("admin");
  const map = await apiMap(request, session.token);
  const free = map.cells.find((c) => c.state === "free");
  const occupied = map.cells.find((c) => c.state === "occupied");
  test.skip(!free || !occupied, "needs at least one free and one occupied cell (the seed provides both)");

  const style = (code: string) =>
    page.getByTestId(`cell-${code}`).evaluate((el) => {
      const s = getComputedStyle(el);
      return { background: s.backgroundColor, border: s.borderTopStyle };
    });
  const [a1, f, o] = [await style("A1"), await style(free!.code), await style(occupied!.code)];

  const rgb = (css: string) => css.match(/\d+/g)!.slice(0, 3).map(Number) as [number, number, number];
  const [fr, fg, fb] = rgb(f.background);
  const [or, og, ob] = rgb(o.background);
  expect(fg, `free ${f.background} should be green`).toBeGreaterThan(Math.max(fr, fb));
  expect(or, `occupied ${o.background} should be red`).toBeGreaterThan(Math.max(og, ob));
  expect(a1.background).not.toBe(f.background);
  expect(a1.background).not.toBe(o.background);
  expect(a1.border).toBe("dashed");
  await expect(page.getByTestId("cell-A1").getByRole("button")).toHaveAccessibleName("A1, transfer point");
});

test("a change made in another session shows up within 5 seconds", async ({ page, request, signIn }) => {
  await signIn("auditor"); // this browser only watches
  const technician = await apiLogin(request, "technician"); // the "other session"
  const headers = { Authorization: `Token ${technician.token}` };
  const target = (await apiMap(request, technician.token)).cells.find((c) => c.state === "free");
  test.skip(!target, "needs a free cell");

  const cell = page.getByTestId(`cell-${target!.code}`);
  await expect(cell).toHaveAttribute("data-state", "free");

  const stamp = Date.now();
  const load = await request.post(`${API}/api/pallets/`, {
    headers,
    data: { location: target!.code, pallet_number: `E2E-${stamp}`, barcode: `E2E${stamp}`, product_name: "E2E test", quantity: 1 },
  });
  expect(load.status()).toBe(201);
  const pallet = (await load.json()) as { id: number };
  try {
    await expect(cell).toHaveAttribute("data-state", "occupied", { timeout: 5_000 });
    await expect(cell).toContainText(`E2E-${stamp}`);
  } finally {
    // Put the stock back even if the check above failed.
    const unload = await request.post(`${API}/api/pallets/${pallet.id}/unload/`, { headers });
    expect(unload.status()).toBe(200);
  }
  await expect(cell).toHaveAttribute("data-state", "free", { timeout: 5_000 });
});

test("after logout, the next user never sees the previous user's cached map", async ({ page, signIn }) => {
  await signIn("admin");
  await expect(page.getByTestId("warehouse-map")).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();

  // Hold the next map request, so anything on screen meanwhile came from a cache.
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/api/locations/**", async (route) => {
    await held;
    await route.continue();
  });
  await loginThroughForm(page, accounts.technician);
  await expect(page.getByTestId("map-loading")).toBeVisible();
  await expect(page.getByTestId("warehouse-map")).toHaveCount(0);
  release();
  await expect(page.getByTestId("warehouse-map")).toBeVisible();
});

test("if refreshing fails, the last map stays with a warning saying how old it is", async ({ page, signIn }) => {
  await signIn("technician");
  await expect(page.getByTestId("warehouse-map")).toBeVisible();
  await expect(page.getByTestId("map-updated")).toBeVisible();

  await page.route("**/api/locations/**", (route) => route.abort("connectionrefused"));
  // One poll plus the client's two retries (about 1 s and 2 s apart).
  await expect(page.getByTestId("map-stale")).toContainText("Showing the map from", { timeout: 15_000 });
  await expect(page.getByTestId("warehouse-map")).toBeVisible();

  await page.unroute("**/api/locations/**");
  await expect(page.getByTestId("map-updated")).toBeVisible({ timeout: 10_000 });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("the whole map fits the screen width, with no sideways page scroll", async ({ page, signIn }) => {
    await signIn("technician");
    const grid = page.getByTestId("warehouse-map");
    await expect(grid).toBeVisible();

    const pageOverflows = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(pageOverflows).toBe(false);
    for (const box of await grid.locator("td[data-state]").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(375);
    }
    await expect(page.getByTestId("legend-free")).toBeInViewport();

    // Every state word is shown whole, not cut to "Occup…" (it's the non-colour signal).
    const cut = await grid.locator("[data-part=state]").evaluateAll((els) =>
      els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.closest("td")!.dataset.testid),
    );
    expect(cut).toEqual([]);
  });
});

/**
 * The seed is always 5×5, so these serve the browser other floors (the API's
 * response shape, built here) to prove the UI follows the data. They test the
 * UI's rendering only; the real API is covered by the tests above.
 */
function fakeFloor(rows: number, columns: number, skip: string[] = []) {
  const letter = (n: number): string => (n > 26 ? letter(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));
  const cells = [];
  for (let row = 1; row <= rows; row += 1) {
    for (let column = 1; column <= columns; column += 1) {
      const code = `${letter(column)}${row}`;
      if (skip.includes(code)) continue;
      const a1 = code === "A1";
      const occupied = !a1 && (row + column) % 4 === 0;
      cells.push({
        code, row, column, column_label: letter(column), is_transfer_point: a1,
        state: a1 ? "transfer_point" : occupied ? "occupied" : "free",
        pallet: occupied
          ? { id: row * 1000 + column, pallet_number: `F-${code}`, barcode: `B${code}`, product_name: "x", quantity: 1, loaded_at: "2026-11-29T10:00:00Z", loaded_by: null }
          : null,
      });
    }
  }
  const storage = cells.length - 1;
  const occupied = cells.filter((c) => c.state === "occupied").length;
  return {
    warehouse: { id: 1, name: "Test", rows, columns },
    summary: { storage_total: storage, occupied, free: storage - occupied },
    cells,
  };
}

test("another floor size needs no UI change (4×9 with a cell out of use)", async ({ page, signIn }) => {
  const floor = fakeFloor(4, 9, ["C3"]);
  await page.route("**/api/locations/**", (route) => route.fulfill({ json: floor }));
  await signIn("auditor");

  const grid = page.getByTestId("warehouse-map");
  await expect(grid).toHaveAttribute("data-columns", "9");
  await expect(grid.locator("thead th")).toHaveText(["A", "B", "C", "D", "E", "F", "G", "H", "I"]);
  await expect(grid.locator("tbody th")).toHaveText(["1", "2", "3", "4"]);
  await expect(grid.locator("td[data-state]")).toHaveCount(35);
  await expect(page.getByTestId("cell-gap")).toHaveCount(1);
  await expect(page.getByTestId("cell-I4")).toBeVisible();
  // The gap is where C3 would be, and D3 is still in its own column.
  const row3 = grid.locator("tbody tr").nth(2).locator("td");
  await expect(row3.nth(2)).toHaveAttribute("data-testid", "cell-gap");
  await expect(row3.nth(3)).toHaveAttribute("data-testid", "cell-D3");
});

test.describe("a large floor on a phone", () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test("12×30 scrolls inside the map, not the page", async ({ page, signIn }) => {
    await page.route("**/api/locations/**", (route) => route.fulfill({ json: fakeFloor(12, 30) }));
    await signIn("technician");
    await expect(page.getByTestId("cell-AD12")).toBeAttached();
    await expect(page.getByTestId("warehouse-map").locator("td[data-state]")).toHaveCount(360);

    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    const scroller = page.getByTestId("warehouse-map").locator("..");
    expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await page.getByTestId("cell-AD12").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("cell-AD12")).toBeInViewport();
  });
});
