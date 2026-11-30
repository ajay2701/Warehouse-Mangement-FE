/**
 * Turns environment variables into dev-server and API settings.
 * Used by vite.config.ts (Node side); kept pure so it can be unit-tested.
 *
 * The evaluator starts `npm start` with HOST and PORT and expects the UI on
 * exactly that address, and supplies the API address as VITE_API_BASE_URL
 * and REACT_APP_API_BASE_URL (API_BASE_URL is also accepted).
 */

export type Env = Record<string, string | undefined>;

export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 5173;
export const DEFAULT_API_BASE_URL = "http://127.0.0.1:8000";

const MAX_PORT = 65535;

/** An unset or blank variable counts as missing. */
function value(env: Env, name: string): string | undefined {
  const raw = env[name]?.trim();
  return raw ? raw : undefined;
}

export function parsePort(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_PORT;
  // Whole digits only: "5173abc" or "51.5" must not quietly become a number.
  if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > MAX_PORT) {
    throw new Error(`PORT must be a whole number from 1 to ${MAX_PORT}, got "${raw}".`);
  }
  return Number(raw);
}

export interface ServerOptions {
  host: string;
  port: number;
  /** Fail if the port is taken, instead of silently moving to another one. */
  strictPort: true;
}

export function serverOptions(env: Env): ServerOptions {
  return {
    host: value(env, "HOST") ?? DEFAULT_HOST,
    port: parsePort(value(env, "PORT")),
    strictPort: true,
  };
}

/** The first one set wins. They are normally equal; VITE_ is this project's own name. */
export const API_URL_VARIABLES = ["VITE_API_BASE_URL", "REACT_APP_API_BASE_URL", "API_BASE_URL"] as const;

/** The first of `names` that is set, as an absolute http(s) URL without a trailing slash. */
export function baseUrlFrom(env: Env, names: readonly string[], fallback: string): string {
  const name = names.find((n) => value(env, n) !== undefined);
  const raw = name ? value(env, name)! : fallback;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${name} must be an absolute http(s) URL, got "${raw}".`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${name} must be an absolute http(s) URL, got "${raw}".`);
  }
  // No trailing slash, so callers can always write `${base}/api/...`.
  return raw.replace(/\/+$/, "");
}

export function apiBaseUrl(env: Env): string {
  return baseUrlFrom(env, API_URL_VARIABLES, DEFAULT_API_BASE_URL);
}
