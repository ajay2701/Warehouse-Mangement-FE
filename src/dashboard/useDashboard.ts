import { useQuery } from "@tanstack/react-query";

import { api } from "../api/index.ts";
import { DASHBOARD_PATH, parseDashboard } from "./dashboard.ts";

/** Counts and stock change with every load/unload; history only changes today's point. */
export const DASHBOARD_POLL_MS = 10_000;

export function useDashboard() {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: async ({ signal }) => parseDashboard(await api.request(DASHBOARD_PATH, { signal })),
    refetchInterval: DASHBOARD_POLL_MS,
    refetchIntervalInBackground: false,
  });
}
