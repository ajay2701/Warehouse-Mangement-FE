import { useQuery } from "@tanstack/react-query";

import { api } from "../api/index.ts";
import { parseShuttles, SHUTTLES_PATH } from "./shuttles.ts";

/**
 * The stored values don't change on their own (no simulation, per the
 * brief), so a slower refresh than the map is enough to stay current if
 * they are changed in the database.
 */
export const SHUTTLE_POLL_MS = 10_000;

export function useShuttles() {
  return useQuery({
    queryKey: ["shuttles"],
    queryFn: async ({ signal }) => parseShuttles(await api.request(SHUTTLES_PATH, { signal })),
    refetchInterval: SHUTTLE_POLL_MS,
    refetchIntervalInBackground: false,
  });
}
