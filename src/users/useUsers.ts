/**
 * The user list and the changes an admin makes to it.
 *
 * After every change, successful or not, the list is fetched again: a refusal
 * (say, another admin changed that user a moment ago) usually means this
 * browser's list was out of date. Changes are never retried automatically.
 * The list itself isn't polled; it refreshes when the tab gets focus again.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../api/index.ts";
import { parseManagedUser, parseUsers, passwordPath, userPath, USERS_PATH } from "./users.ts";

export const USERS_QUERY_KEY = ["users"] as const;

export function useUsers() {
  return useQuery({
    queryKey: USERS_QUERY_KEY,
    queryFn: async ({ signal }) => parseUsers(await api.request(USERS_PATH, { signal })),
  });
}

function useRefreshAfter() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: USERS_QUERY_KEY });
}

export function useCreateUser() {
  const onSettled = useRefreshAfter();
  return useMutation({
    mutationFn: async (body: { username: string; role: string; password: string }) =>
      parseManagedUser(await api.request(USERS_PATH, { method: "POST", body })),
    onSettled,
  });
}

export function useUpdateUser() {
  const onSettled = useRefreshAfter();
  return useMutation({
    mutationFn: async ({ id, changes }: { id: number; changes: { role?: string; is_active?: boolean } }) =>
      parseManagedUser(await api.request(userPath(id), { method: "PATCH", body: changes })),
    onSettled,
  });
}

export function useSetPassword() {
  const onSettled = useRefreshAfter();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: { password: string; current_password?: string } }) =>
      api.request<void>(passwordPath(id), { method: "POST", body }),
    onSettled,
  });
}
