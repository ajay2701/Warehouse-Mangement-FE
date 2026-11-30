/**
 * One user: role (changed in place), active or not, last login, and the
 * actions the admin may take on them. Deactivating asks for confirmation;
 * everything else is easy to undo.
 */
import { Alert, Badge, Button, Card, Divider, Group, Select, Stack, Text } from "@mantine/core";
import { useState } from "react";

import { ApiError } from "../api/client.ts";
import { Initials, StatusPill } from "../components/ui.tsx";
import { useUpdateUser } from "./useUsers.ts";
import { allowedActions, roleChoices, type ManagedUser } from "./users.ts";

const when = (iso: string) => new Date(iso).toLocaleString();

interface Props {
  user: ManagedUser;
  myId: number;
  onChanged: (message: string) => void;
  onSetPassword: (user: ManagedUser) => void;
}

export function UserCard({ user, myId, onChanged, onSetPassword }: Props) {
  const can = allowedActions(user, myId);
  const update = useUpdateUser();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // The role picked while the change is on its way; the list's value afterwards.
  const [pendingRole, setPendingRole] = useState<string | null>(null);

  async function change(changes: { role?: string; is_active?: boolean }, message: (u: ManagedUser) => string) {
    if (update.isPending) return;
    setError(null);
    try {
      onChanged(message(await update.mutateAsync({ id: user.id, changes })));
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      setError(e.message);
    } finally {
      setPendingRole(null);
      setConfirming(false);
    }
  }

  function changeRole(role: string | null) {
    if (!role || role === user.role) return;
    setPendingRole(role);
    void change({ role }, (u) => `${u.username} is now ${u.role_label}. This applies from their next action.`);
  }

  const busy = update.isPending;
  return (
    <Card padding="lg" data-testid="user-card" data-username={user.username} data-active={user.is_active}>
      <Stack gap="md" h="100%">
        {/* Wraps on narrow cards: the pill moves under the name rather than either being cut. */}
        <Group justify="space-between" wrap="wrap" gap="xs">
          <Group gap="sm" wrap="nowrap" miw={0}>
            <Initials name={user.username} />
            <Text fw={700} size="lg" style={{ overflowWrap: "anywhere" }} data-testid="user-name">
              {user.username}
            </Text>
            {can.isSelf && (
              <Badge variant="light" color="blue" size="sm" style={{ textTransform: "uppercase", flex: "none" }}>
                You
              </Badge>
            )}
          </Group>
          <StatusPill color={user.is_active ? "green" : "gray"} testId="user-status">
            {user.is_active ? "Active" : "Deactivated"}
          </StatusPill>
        </Group>

        <Select
          label="Role"
          data={roleChoices(user)}
          value={pendingRole ?? user.role}
          onChange={changeRole}
          disabled={!can.changeRole || busy}
          description={can.isSelf ? "You can't remove your own admin role." : undefined}
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
          data-testid="user-role"
        />

        {error && (
          <Alert color="red" role="alert" data-testid="user-error" withCloseButton onClose={() => setError(null)} closeButtonLabel="Dismiss">
            {error}
          </Alert>
        )}

        <Divider mt="auto" />
        {confirming ? (
          <Stack gap="xs" data-testid="deactivate-confirm">
            <Text size="sm">
              {user.username} will be logged out everywhere and won't be able to log in. Their history is kept, and you can
              reactivate them later.
            </Text>
            <Group gap="xs">
              <Button color="red" size="sm" loading={busy} onClick={() => void change({ is_active: false }, (u) => `${u.username} can no longer log in and has been logged out everywhere.`)}>
                Deactivate {user.username}
              </Button>
              <Button variant="default" size="sm" disabled={busy} onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </Group>
          </Stack>
        ) : (
          <Group justify="space-between" gap="xs" wrap="wrap">
            <Text size="sm" c="dimmed" data-testid="user-last-login">
              {user.last_login ? `Last login: ${when(user.last_login)}` : "Never logged in"}
            </Text>
            <Group gap="xs" wrap="nowrap">
              {can.setPassword && (
                <Button variant="default" size="sm" disabled={busy} onClick={() => onSetPassword(user)}>
                  {can.isSelf ? "Change password" : "Set password"}
                </Button>
              )}
              {can.deactivate && (
                <Button variant="outline" color="red" size="sm" disabled={busy} onClick={() => setConfirming(true)} styles={{ root: { borderColor: "var(--mantine-color-red-3)" } }}>
                  Deactivate
                </Button>
              )}
              {can.reactivate && (
                <Button variant="default" size="sm" loading={busy} onClick={() => void change({ is_active: true }, (u) => `${u.username} can log in again.`)}>
                  Reactivate
                </Button>
              )}
            </Group>
          </Group>
        )}
      </Stack>
    </Card>
  );
}
