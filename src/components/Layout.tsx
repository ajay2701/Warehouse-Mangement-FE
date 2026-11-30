/**
 * The frame around logged-in pages: a sidebar with the menu (only the pages
 * this user's capabilities allow) and, at its foot, the user and Log out.
 * The page itself sits in a white panel. On narrow screens a top bar holds
 * the menu button and the sidebar slides in.
 */
import { AppShell, Burger, Button, Group, NavLink, Paper, Stack, Text, Title } from "@mantine/core";
import { useDisclosure, useMediaQuery } from "@mantine/hooks";
import { IconForklift, IconHome, IconLayoutDashboard, IconMap, IconUsers, type Icon } from "@tabler/icons-react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";

import { useAuth } from "../auth/AuthContext.tsx";
import { visiblePages, type PageKey } from "../navigation.ts";
import classes from "./Layout.module.css";
import { Initials } from "./ui.tsx";

const ICONS: Record<PageKey, Icon> = {
  warehouse: IconMap,
  shuttle: IconForklift,
  dashboard: IconLayoutDashboard,
  users: IconUsers,
};

function Logo() {
  return (
    <Group gap="sm" wrap="nowrap">
      <span className={classes.logo} aria-hidden>
        <IconHome size={20} stroke={2} />
      </span>
      <Title order={1} size="h4">
        Warehouse
      </Title>
    </Group>
  );
}

export function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [opened, { toggle, close }] = useDisclosure(false);
  const narrow = useMediaQuery("(max-width: 48em)") ?? false;

  function onLogout() {
    void logout(); // ends the session at once; the server call finishes in the background
    // Plain /login: an explicit logout shouldn't send the next person who logs
    // in here to this user's page (a 401 does keep ?next=, via RequireAuth).
    navigate("/login", { replace: true });
  }

  return (
    <AppShell
      className={classes.shell}
      header={{ height: 56, collapsed: !narrow }}
      navbar={{ width: 260, breakpoint: "sm", collapsed: { mobile: !opened } }}
      padding={narrow ? "xs" : "sm"}
      classNames={{ navbar: classes.navbar, main: classes.main }}
    >
      <AppShell.Header>
        <Group h="100%" px="md" gap="sm" wrap="nowrap">
          <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Menu" />
          {narrow && <Logo />}
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="md" aria-label="Main">
        {!narrow && (
          <AppShell.Section mb="xl" mt={4}>
            <Logo />
          </AppShell.Section>
        )}
        <AppShell.Section grow>
          <Stack gap={4}>
            {visiblePages(user).map((page) => {
              const PageIcon = ICONS[page.key as PageKey];
              return (
                <NavLink
                  key={page.key}
                  component={Link}
                  to={page.path}
                  label={page.label}
                  leftSection={<PageIcon size={18} stroke={1.6} aria-hidden />}
                  active={location.pathname === page.path}
                  onClick={close}
                  className={classes.link}
                  data-testid={`nav-${page.key}`}
                />
              );
            })}
          </Stack>
        </AppShell.Section>
        <AppShell.Section>
          <Group justify="space-between" wrap="nowrap" gap="xs">
            <Group gap="sm" wrap="nowrap" miw={0}>
              <Initials name={user?.username ?? ""} />
              <div style={{ minWidth: 0 }}>
                <Text size="sm" fw={500} truncate data-testid="current-user">
                  {user?.username}
                </Text>
                <Text className={classes.role} data-testid="current-role">
                  {user?.role}
                </Text>
              </div>
            </Group>
            <Button size="xs" variant="default" onClick={onLogout}>
              Log out
            </Button>
          </Group>
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main>
        <Paper withBorder className={classes.panel}>
          <Outlet />
        </Paper>
      </AppShell.Main>
    </AppShell>
  );
}
