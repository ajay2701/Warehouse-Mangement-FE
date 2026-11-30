/**
 * End-to-end tests against an ALREADY RUNNING UI and API (the evaluator
 * starts both; there is deliberately no `webServer` here).
 *
 *   npm test                 run the suite (headless Chromium)
 *
 * Settings come from the environment (see config/e2e.ts and README "Tests").
 * For local runs a git-ignored `.env` is read too; real variables win.
 */
import { existsSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";

import { uiBaseUrl } from "./config/e2e.ts";

if (existsSync(".env")) process.loadEnvFile(".env"); // never overrides variables already set

export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  // One worker, in file order. The demo accounts are shared and the API keeps
  // one token per user, so a test that logs out would end a parallel test's
  // session as the same user; later tests also change the shared warehouse.
  workers: 1,
  fullyParallel: false,
  retries: 0, // a flaky test should show up as a failure, not be retried into a pass
  forbidOnly: true, // a stray test.only must not silently skip the rest
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: [
    ["list"],
    // Full report (every test, not only failures), where the evaluator asks for it.
    ["json", { outputFile: process.env.PLAYWRIGHT_JSON_OUTPUT_FILE || "test-results/results.json" }],
  ],
  outputDir: "test-results/artifacts",
  use: {
    baseURL: uiBaseUrl(process.env),
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
