/** Full-area messages: checking the session, API unreachable, not allowed, not found. */
import { Alert, Button, Center, Group, Loader, Stack, Text, Title } from "@mantine/core";
import { Link } from "react-router";

import type { ApiError } from "../api/client.ts";

export function Checking({ label }: { label: string }) {
  return (
    <Center mih="60vh">
      <Stack align="center" gap="xs" data-testid="checking-session">
        <Loader />
        <Text c="dimmed">{label}</Text>
      </Stack>
    </Center>
  );
}

export function Unavailable({ error, onRetry, onLogout }: { error: ApiError; onRetry: () => void; onLogout: () => void }) {
  return (
    <Center mih="60vh" p="md">
      <Stack maw={420} data-testid="api-unavailable">
        <Alert color="orange" title="Can't reach the server">
          {error.message}
        </Alert>
        <Group>
          <Button onClick={onRetry}>Try again</Button>
          <Button variant="default" onClick={onLogout}>
            Log out
          </Button>
        </Group>
      </Stack>
    </Center>
  );
}

export function NotAllowed() {
  return (
    <Stack maw={480} data-testid="not-allowed">
      <Title order={2}>Not available for your role</Title>
      <Text>Your account doesn't have access to this page. Ask an admin if you need it.</Text>
      <Button component={Link} to="/" w="fit-content">
        Go to the warehouse
      </Button>
    </Stack>
  );
}

export function NotFound() {
  return (
    <Stack maw={480} data-testid="not-found">
      <Title order={2}>Page not found</Title>
      <Button component={Link} to="/" w="fit-content">
        Go to the warehouse
      </Button>
    </Stack>
  );
}
