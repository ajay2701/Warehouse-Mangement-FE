/**
 * Two people at once, each in their own browser (separate contexts: separate
 * storage, separate logins). What one does must reach the other's map within
 * 5 seconds, by the map's own polling: nothing tells the second browser.
 */
import { API, apiLogin, expect, signInPage, test } from "./fixtures.ts";

test("a technician's load and unload in one browser reach an auditor's map in another within 5 s", async ({ browser, page: auditorPage, request, signIn }) => {
  const auditor = await signIn("auditor");
  const technicianContext = await browser.newContext();
  const technicianPage = await technicianContext.newPage();
  const stamp = `${Date.now()}`;
  const palletNumber = `E2E-2BR-${stamp}`;
  try {
    await signInPage(technicianPage, request, "technician");

    // A free cell, as both browsers currently see it.
    const cells = ((await (await request.get(`${API}/api/locations/`, { headers: { Authorization: `Token ${auditor.token}` } })).json()) as {
      cells: { code: string; state: string }[];
    }).cells;
    const target = cells.find((c) => c.state === "free")!.code;
    const watched = auditorPage.getByTestId(`cell-${target}`);
    await expect(watched).toHaveAttribute("data-state", "free");

    // The technician loads through the UI in their own browser.
    await technicianPage.getByRole("button", { name: "Load pallet" }).click();
    const dialog = technicianPage.getByRole("dialog", { name: "Load pallet" });
    await dialog.getByLabel("Pallet number").fill(palletNumber);
    await dialog.getByLabel("Barcode").fill(`E2E2BR${stamp}`);
    await dialog.getByLabel("Item / product name").fill("Two-browser test");
    await dialog.getByLabel("Quantity").fill("3");
    await dialog.getByLabel("Destination location").click();
    await technicianPage.getByRole("option", { name: target, exact: true }).click();
    await dialog.getByRole("button", { name: "Load pallet" }).click();
    await expect(technicianPage.getByTestId("stock-success")).toContainText(palletNumber);

    // From the moment it's done, the auditor has at most 5 seconds.
    await expect(watched).toHaveAttribute("data-state", "occupied", { timeout: 5_000 });
    await expect(watched).toContainText(target);

    // And back: the technician unloads; the auditor sees the cell free again.
    await technicianPage.getByTestId(`cell-${target}`).getByRole("button").click();
    await technicianPage.getByRole("button", { name: "Unload", exact: true }).click();
    await technicianPage.getByRole("button", { name: "Unload pallet" }).click();
    await expect(technicianPage.getByTestId("stock-success")).toContainText(`${palletNumber} was unloaded`);
    await expect(watched).toHaveAttribute("data-state", "free", { timeout: 5_000 });

    // The two browsers really were two sessions: different users on screen.
    await expect(auditorPage.getByTestId("current-role")).toHaveText("auditor");
    await expect(technicianPage.getByTestId("current-role")).toHaveText("technician");
  } finally {
    // Put the stock back if the test stopped half-way.
    const technician = await apiLogin(request, "technician");
    const headers = { Authorization: `Token ${technician.token}` };
    const all = ((await (await request.get(`${API}/api/locations/`, { headers })).json()) as {
      cells: { pallet: { id: number; pallet_number: string } | null }[];
    }).cells;
    const left = all.find((c) => c.pallet?.pallet_number === palletNumber);
    if (left) await request.post(`${API}/api/pallets/${left.pallet!.id}/unload/`, { headers });
    await technicianContext.close();
  }
});
