/**
 * Load and unload requests. After either one, success or failure, the map is
 * refreshed at once: on success it shows the new state, and a failure such
 * as 409 "occupied" usually means this browser's map was out of date.
 *
 * Never retried automatically: repeating a POST that may have reached the
 * server could load twice. (The API would refuse a duplicate pallet number
 * anyway, but the user should decide.)
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "../api/index.ts";
import { MAP_QUERY_KEY } from "./useWarehouseMap.ts";

export interface Pallet {
  id: number;
  pallet_number: string;
  location: string;
}

export const LOAD_PATH = "/api/pallets/";
export const unloadPath = (palletId: number) => `/api/pallets/${palletId}/unload/`;

export function useLoadPallet() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.request<Pallet>(LOAD_PATH, { method: "POST", body }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: MAP_QUERY_KEY }),
  });
}

export function useUnloadPallet() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (palletId: number) => api.request<Pallet>(unloadPath(palletId), { method: "POST" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: MAP_QUERY_KEY }),
  });
}
