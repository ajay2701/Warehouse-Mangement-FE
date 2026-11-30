/**
 * Shuttle status (all roles): identifier, status and battery as stored in the
 * database. Read-only, as the brief asks. Every shuttle the API returns gets
 * a card, so a second shuttle needs no UI change.
 */
import { Alert, Button, Card, Divider, Group, Loader, Progress, SimpleGrid, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { IconForklift } from "@tabler/icons-react";

import { StatusPill } from "../components/ui.tsx";

import { batteryLevel, statusColour, type Shuttle } from "../shuttle/shuttles.ts";
import { useShuttles } from "../shuttle/useShuttles.ts";

const when = (iso: string) => new Date(iso).toLocaleString();

function ShuttleCard({ shuttle }: { shuttle: Shuttle }) {
  const battery = batteryLevel(shuttle.battery_percent);
  return (
    <Card padding="lg" data-testid={`shuttle-${shuttle.identifier}`}>
      <Stack gap="md">
        <Group justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <ThemeIcon variant="light" color="gray" size={40} radius="md" aria-hidden>
              <IconForklift size={20} stroke={1.6} color="var(--mantine-color-dark-7)" />
            </ThemeIcon>
            <Title order={3} size="h4" data-testid="shuttle-identifier">
              {shuttle.identifier}
            </Title>
          </Group>
          <StatusPill color={statusColour(shuttle.status)} testId="shuttle-status">
            {shuttle.status_label}
          </StatusPill>
        </Group>
        <Stack gap={8}>
          <Group justify="space-between">
            <Text size="sm" id={`battery-label-${shuttle.id}`}>
              Battery
            </Text>
            <Text size="sm" fw={700} data-testid="shuttle-battery">
              {shuttle.battery_percent}% <Text span c="dimmed" fw={400} size="sm">({battery.word})</Text>
            </Text>
          </Group>
          {/* The label goes on the section: that's the element with role="progressbar". */}
          <Progress.Root size="sm" radius="xl" data-testid="shuttle-battery-bar">
            <Progress.Section
              value={shuttle.battery_percent}
              color={battery.colour}
              aria-labelledby={`battery-label-${shuttle.id}`}
            />
          </Progress.Root>
        </Stack>
        <Divider />
        <Text size="xs" c="dimmed">
          Last changed in the database: <time dateTime={shuttle.updated_at}>{when(shuttle.updated_at)}</time>
        </Text>
      </Stack>
    </Card>
  );
}

export function ShuttlePage() {
  return (
    <div data-testid="page-shuttle">
      <ShuttleContent />
    </div>
  );
}

function ShuttleContent() {
  const { data, error, isPending, isError, refetch, isFetching } = useShuttles();

  if (isPending) {
    return (
      <Group>
        <Loader size="sm" />
        <Text c="dimmed">Loading shuttle status…</Text>
      </Group>
    );
  }
  if (!data) {
    return (
      <Stack maw={480}>
        <Alert color="red" title="Couldn't load the shuttle status" data-testid="shuttle-error">
          {error?.message}
        </Alert>
        <Button onClick={() => void refetch()} loading={isFetching} w="fit-content">
          Try again
        </Button>
      </Stack>
    );
  }

  return (
    <Stack gap="lg">
      <Title order={2}>{data.shuttles.length === 1 ? "Shuttle" : "Shuttles"}</Title>
      {isError && (
        <Text size="sm" c="orange.8" role="status" data-testid="shuttle-stale">
          Can't refresh ({error.message}). Showing the last known values.
        </Text>
      )}
      {data.shuttles.length === 0 ? (
        <Alert color="gray" data-testid="no-shuttles">
          No shuttle is set up for warehouse {data.warehouse.name}.
        </Alert>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
          {data.shuttles.map((s) => (
            <ShuttleCard key={s.id} shuttle={s} />
          ))}
        </SimpleGrid>
      )}
    </Stack>
  );
}
