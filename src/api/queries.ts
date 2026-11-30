/**
 * Server data cache (TanStack Query), shared by every page.
 *
 * Why a library rather than a hand-written interval: the map must show other
 * sessions' changes within 5 seconds, and with it come the details that are
 * easy to get wrong: pause while the tab is hidden, refresh when it's shown
 * again or the network returns, keep the last good data when a refresh
 * fails, never run two requests for the same thing, and let load/unload
 * refresh the map at once (one shared cache).
 */
import { QueryClient } from "@tanstack/react-query";

import { ApiError } from "./client.ts";

/**
 * Retry only what may fix itself (network, timeout, 5xx), twice.
 * 4xx answers (no permission, not found, bad request) won't change by asking again.
 */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: shouldRetry,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
      },
    },
  });
}
