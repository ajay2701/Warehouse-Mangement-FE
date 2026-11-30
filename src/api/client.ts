/**
 * The one place the UI talks to the API.
 *
 * - Joins paths onto the configured base URL and sends/receives JSON.
 * - Attaches `Authorization: Token <key>`, but only to our own API.
 * - Turns every failure into an ApiError the UI can show and branch on.
 * - On 401 (token expired, revoked or the user deactivated) calls
 *   `onUnauthorized`, so the app can log out. Not for requests sent with
 *   `auth: false` (login), where 401 just means "wrong password".
 *
 * Environment-neutral (fetch is injectable), so it is unit-tested under Node.
 */

/** The API's error body for 400/404/409 (see the API README). 401/403 have only `detail`. */
interface ApiErrorBody {
  detail?: unknown;
  code?: unknown;
  field?: unknown;
  errors?: unknown;
}

export type FieldErrors = Record<string, string[]>;

/** Client-side codes, alongside the API's own (`occupied`, `invalid`, ...). */
export const NETWORK_ERROR = "network";
export const TIMEOUT_ERROR = "timeout";
export const BAD_RESPONSE = "bad_response";

export class ApiError extends Error {
  /** HTTP status, or 0 when no response arrived (network, timeout). */
  readonly status: number;
  /** A stable id: the API's `code`, a client code above, or `http_<status>`. */
  readonly code: string;
  /** The input the error is about, if any. */
  readonly field: string | null;
  /** Messages per input, for highlighting form fields. */
  readonly fieldErrors: FieldErrors;

  constructor(message: string, status: number, code: string, field: string | null = null, fieldErrors: FieldErrors = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.field = field;
    this.fieldErrors = fieldErrors;
  }
}

/** Shown when the API gives no usable message (e.g. a proxy's HTML error page). */
export function fallbackMessage(status: number): string {
  if (status === 401) return "Your session has ended. Please log in again.";
  if (status === 403) return "You don't have permission to do that.";
  if (status === 404) return "Not found.";
  if (status === 429) return "Too many attempts. Please wait a moment and try again.";
  if (status >= 500) return "The server had a problem. Please try again.";
  return `The request failed (HTTP ${status}).`;
}

function asFieldErrors(value: unknown): FieldErrors {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: FieldErrors = {};
  for (const [key, messages] of Object.entries(value)) {
    const list = Array.isArray(messages) ? messages : [messages];
    result[key] = list.filter((m): m is string => typeof m === "string");
  }
  return result;
}

function errorFromBody(status: number, body: unknown): ApiError {
  const b = (body && typeof body === "object" ? body : {}) as ApiErrorBody;
  const message = typeof b.detail === "string" && b.detail ? b.detail : fallbackMessage(status);
  const code = typeof b.code === "string" && b.code ? b.code : `http_${status}`;
  const field = typeof b.field === "string" ? b.field : null;
  return new ApiError(message, status, code, field, asFieldErrors(b.errors));
}

export type Query = Record<string, string | number | boolean | null | undefined>;

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** Sent as JSON. */
  body?: unknown;
  /** Added to the URL; null/undefined/"" values are left out. */
  query?: Query;
  /** false: no stored token, and a 401 doesn't log out (used by login). Default true. */
  auth?: boolean;
  /**
   * Send this token instead of the stored one. Used by logout, which clears
   * the stored token first so a slow or lost request can't leave it behind.
   */
  token?: string;
  signal?: AbortSignal;
  /** Overrides the client's default timeout. */
  timeoutMs?: number;
}

export interface ClientConfig {
  baseUrl: string;
  getToken: () => string | null;
  onUnauthorized: () => void;
  fetch?: typeof fetch;
  /** Free-tier hosts can take about a minute to wake up, so this is generous. */
  timeoutMs?: number;
}

export const DEFAULT_TIMEOUT_MS = 90_000;

export interface ApiClient {
  request<T>(pathOrUrl: string, options?: RequestOptions): Promise<T>;
}

export function createApiClient(config: ClientConfig): ApiClient {
  const base = config.baseUrl.replace(/\/+$/, "");
  const doFetch = config.fetch ?? ((input, init) => fetch(input, init));

  function buildUrl(pathOrUrl: string, query?: Query): URL {
    let url: URL;
    if (/^[a-z][a-z0-9+.-]*:/i.test(pathOrUrl)) {
      // Absolute URLs (e.g. a page's `next` link) must point at our API:
      // the token must never be sent anywhere else.
      if (pathOrUrl !== base && !pathOrUrl.startsWith(`${base}/`) && !pathOrUrl.startsWith(`${base}?`)) {
        throw new ApiError("Refusing to send a request outside the API.", 0, "foreign_url");
      }
      url = new URL(pathOrUrl);
    } else {
      url = new URL(`${base}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`);
    }
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
    }
    return url;
  }

  async function request<T>(pathOrUrl: string, options: RequestOptions = {}): Promise<T> {
    const { method = "GET", body, query, auth = true, signal } = options;
    const url = buildUrl(pathOrUrl, query);

    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const token = options.token ?? (auth ? config.getToken() : null);
    if (token) headers.Authorization = `Token ${token}`;

    const timeout = AbortSignal.timeout(options.timeoutMs ?? config.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

    let response: Response;
    try {
      response = await doFetch(url.toString(), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: combined,
      });
    } catch (error) {
      if (signal?.aborted) throw error; // the caller cancelled: not an error to show
      if (timeout.aborted) {
        throw new ApiError("The server took too long to answer. It may be waking up; please try again.", 0, TIMEOUT_ERROR);
      }
      throw new ApiError("Can't reach the server. Check your connection and try again.", 0, NETWORK_ERROR);
    }

    if (response.status === 204) return undefined as T;

    const text = await response.text();
    let parsed: unknown;
    let isJson = false;
    if (text) {
      try {
        parsed = JSON.parse(text);
        isJson = true;
      } catch {
        // Not JSON, e.g. an HTML error page from a proxy. Handled below.
      }
    }

    if (!response.ok) {
      if (response.status === 401 && auth) config.onUnauthorized();
      throw errorFromBody(response.status, isJson ? parsed : undefined);
    }
    if (!isJson) {
      throw new ApiError("The server sent an unexpected response.", response.status, BAD_RESPONSE);
    }
    return parsed as T;
  }

  return { request };
}
