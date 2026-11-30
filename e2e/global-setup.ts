/**
 * Runs once before the tests: stop early, with one clear message, if the
 * environment can't work (missing credentials, UI or API not running),
 * instead of every test timing out with the same confusing error.
 */
import { demoAccounts, testApiBaseUrl, uiBaseUrl } from "../config/e2e.ts";

async function reachable(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    return response.ok ? null : `HTTP ${response.status}`;
  } catch (error) {
    return (error as Error).message;
  }
}

export default async function globalSetup() {
  demoAccounts(process.env); // throws naming every missing EVAL_* variable

  const ui = uiBaseUrl(process.env);
  const api = testApiBaseUrl(process.env);
  const problems: string[] = [];
  const uiError = await reachable(ui);
  if (uiError) problems.push(`UI not reachable at ${ui} (${uiError}). Start it with \`npm start\`.`);
  const apiError = await reachable(`${api}/health/`);
  if (apiError) problems.push(`API not reachable at ${api}/health/ (${apiError}). Start the API (see the API README).`);
  if (problems.length) throw new Error(problems.join("\n"));
}
