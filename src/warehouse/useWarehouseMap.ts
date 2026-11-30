import { useQuery } from "@tanstack/react-query";

import { api } from "../api/index.ts";
import { MAP_PATH, parseMap } from "./map.ts";

/**
 * How often the map asks the API while the tab is visible. The brief allows
 * at most 5 s for another session's change to appear; 3 s leaves room for
 * the request itself and a slow network.
 */
export const MAP_POLL_MS = 3_000;

/** Cache key; load/unload (8.3) invalidate it so the map refreshes at once. */
export const MAP_QUERY_KEY = ["warehouse-map"] as const;

export function useWarehouseMap() {
  return useQuery({
    queryKey: MAP_QUERY_KEY,
    queryFn: async ({ signal }) => parseMap(await api.request(MAP_PATH, { signal })),
    refetchInterval: MAP_POLL_MS,
    refetchIntervalInBackground: false, // hidden tab: no polling ("while the application is active")
  });
}
