/**
 * User administration (admins only; the route guard and the API both refuse
 * everyone else): add users, change roles, set passwords, deactivate and
 * reactivate. Users are never deleted, so their history keeps a name.
 */
import { Alert, Button, Group, Loader, SimpleGrid, Stack, Text, TextInput, Title } from "@mantine/core";
import { IconPlus, IconSearch } from "@tabler/icons-react";
import { useState } from "react";
import { useNavigate } from "react-router";

import { useAuth } from "../auth/AuthContext.tsx";
import { CreateUserDialog } from "../users/CreateUserDialog.tsx";
import { PasswordDialog } from "../users/PasswordDialog.tsx";
import { UserCard } from "../users/UserCard.tsx";
import { useUsers } from "../users/useUsers.ts";
import { filterUsers, type ManagedUser } from "../users/users.ts";

export function UsersPage() {
  const { user: me, logout } = useAuth();
  const navigate = useNavigate();
  const { data: users, error, isPending, isError, refetch, isFetching } = useUsers();
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [passwordFor, setPasswordFor] = useState<ManagedUser | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (!me) return null; // the route guard only renders this page for a logged-in user

  function passwordSet(user: ManagedUser) {
    setPasswordFor(null);
    if (user.id === me!.id) {
      // The API has just ended every session of ours, this one included.
      void logout();
      navigate("/login", { replace: true });
      return;
    }
    setDone(`${user.username}'s password has been set. They have been logged out and must use the new one.`);
  }

  let body;
  if (isPending) {
    body = <Loader size="sm" aria-label="Loading users" />;
  } else if (isError && !users) {
    body = (
      <Stack maw={480}>
        <Alert color="red" title="Couldn't load the users" data-testid="users-error">
          {error.message}
        </Alert>
        <Button onClick={() => void refetch()} loading={isFetching} w="fit-content">
          Try again
        </Button>
      </Stack>
    );
  } else {
    const shown = filterUsers(users, search);
    body = (
      <>
        <TextInput label="Search" placeholder="Username or role" leftSection={<IconSearch size={16} stroke={1.6} aria-hidden />} value={search} onChange={(e) => setSearch(e.currentTarget.value)} maw={360} />
        {shown.length === 0 ? (
          <Text c="dimmed" data-testid="users-empty">
            {`No user matches "${search.trim()}".`}
          </Text>
        ) : (
          <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
            {shown.map((u) => (
              <UserCard key={u.id} user={u} myId={me.id} onChanged={setDone} onSetPassword={setPasswordFor} />
            ))}
          </SimpleGrid>
        )}
      </>
    );
  }

  return (
    <Stack data-testid="page-users">
      <Group justify="space-between" align="flex-start">
        <Title order={2}>Users</Title>
        <Button onClick={() => setAdding(true)} leftSection={<IconPlus size={16} stroke={2} aria-hidden />}>
          Add user
        </Button>
      </Group>
      <Text size="sm" c="dimmed">
        Users are deactivated rather than deleted, so the stock history keeps showing who did what.
      </Text>
      {done && (
        <Alert color="green" withCloseButton onClose={() => setDone(null)} role="status" data-testid="users-success" closeButtonLabel="Dismiss">
          {done}
        </Alert>
      )}
      {body}
      <CreateUserDialog
        opened={adding}
        onClose={() => setAdding(false)}
        onCreated={(u) => {
          setAdding(false);
          setSearch("");
          setDone(`${u.username} has been added as ${u.role_label}. They can log in now.`);
        }}
      />
      <PasswordDialog user={passwordFor} isSelf={passwordFor?.id === me.id} onClose={() => setPasswordFor(null)} onDone={passwordSet} />
    </Stack>
  );
}
