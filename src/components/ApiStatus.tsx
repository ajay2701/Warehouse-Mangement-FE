/**
 * Small badge: can the browser reach the API? Shown on the login page, where
 * it explains a slow first login (free hosting puts the API to sleep).
 */
import { Badge, Group, Text } from "@mantine/core";
import { useEffect, useState } from "react";

import { api, ApiError } from "../api/index.ts";

type ApiState = "checking" | "reachable" | "unreachable";

const COLOUR: Record<ApiState, string> = { checking: "gray", reachable: "green", unreachable: "red" };

export function ApiStatus() {
  const [apiState, setApiState] = useState<ApiState>("checking");

  useEffect(() => {
    const controller = new AbortController();
    api
      .request<{ status: string }>("/health/", { auth: false, signal: controller.signal })
      .then((body) => setApiState(body.status === "ok" ? "reachable" : "unreachable"))
      .catch((error: unknown) => {
        if (error instanceof ApiError) setApiState("unreachable");
        // anything else is our own cancel (unmount): nothing to show
      });
    return () => controller.abort(); // StrictMode runs effects twice in development
  }, []);

  return (
    <Group gap="xs" justify="center">
      <Text size="sm" c="dimmed">
        Server
      </Text>
      <Badge color={COLOUR[apiState]} variant="light" data-testid="api-status">
        {apiState}
      </Badge>
    </Group>
  );
}
