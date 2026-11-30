/**
 * Login form. On success the session becomes "authenticated" and this page
 * redirects to `?next=` (checked by safeNext) or the warehouse.
 */
import { Alert, Button, Center, Group, Paper, PasswordInput, Stack, TextInput, Title } from "@mantine/core";
import { IconHome } from "@tabler/icons-react";
import { useState, type FormEvent } from "react";
import { Navigate, useSearchParams } from "react-router";

import { ApiError } from "../api/client.ts";
import { useAuth } from "../auth/AuthContext.tsx";
import { safeNext } from "../auth/redirect.ts";
import { ApiStatus } from "../components/ApiStatus.tsx";
import layoutClasses from "../components/Layout.module.css";

export function LoginPage() {
  const { state, login } = useAuth();
  const [params] = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (state.status === "authenticated") return <Navigate to={safeNext(params.get("next"))} replace />;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (!username.trim() || !password) {
      setError("Enter your username and password.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      // The password is sent exactly as typed: spaces can be part of it.
      await login(username.trim(), password);
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      setError(err.message); // "Invalid username or password.", throttled, can't reach server...
      setPassword("");
    } finally {
      setSubmitting(false);
    }
  }

  const ended = state.status === "anonymous" && state.ended && !error;

  return (
    <Center mih="100vh" p="md" bg="gray.1">
      <Paper withBorder p="xl" w="100%" maw={380}>
        <form onSubmit={onSubmit} noValidate>
          <Stack>
            <Group gap="sm" wrap="nowrap">
              <span className={layoutClasses.logo} aria-hidden>
                <IconHome size={20} stroke={2} />
              </span>
              <Title order={1} size="h3">
                Warehouse login
              </Title>
            </Group>
            {ended && (
              <Alert color="blue" data-testid="session-ended">
                Your session has ended. Please log in again.
              </Alert>
            )}
            {error && (
              <Alert color="red" role="alert" data-testid="login-error">
                {error}
              </Alert>
            )}
            <TextInput
              label="Username"
              name="username"
              autoComplete="username"
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.currentTarget.value)}
              disabled={submitting}
            />
            <PasswordInput
              label="Password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.currentTarget.value)}
              disabled={submitting}
            />
            <Button type="submit" loading={submitting} fullWidth>
              Log in
            </Button>
            <ApiStatus />
          </Stack>
        </form>
      </Paper>
    </Center>
  );
}
