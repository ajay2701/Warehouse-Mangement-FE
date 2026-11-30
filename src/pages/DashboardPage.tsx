/**
 * Auditor dashboard (auditors and admins; the route guard and the API both
 * refuse technicians): current counts, occupancy over the past days, recent
 * activity and the pallets in stock.
 *
 * The chart is also given as a table, so the numbers never depend on reading
 * a chart (or on seeing colour).
 */
import "@mantine/charts/styles.css"; // only with this page, which is loaded on demand

import { BarChart } from "@mantine/charts";
import { Alert, Button, Card, Group, Loader, SimpleGrid, Stack, Table, Text, TextInput, Title } from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import { useState } from "react";

import { StatCard } from "../components/ui.tsx";
import { chartRows, filterStock, type Dashboard } from "../dashboard/dashboard.ts";
import { useDashboard } from "../dashboard/useDashboard.ts";

const when = (iso: string) => new Date(iso).toLocaleString();

function History({ data }: { data: Dashboard }) {
  const rows = chartRows(data.history);
  return (
    <Card padding="lg">
      <Stack gap="sm">
        <Title order={3} size="h4">Occupancy, last {data.history.length} days</Title>
        <BarChart
          h={260}
          data={rows}
          dataKey="day"
          type="stacked"
          series={[
            { name: "occupied", label: "Occupied", color: "red.4" },
            { name: "free", label: "Free", color: "green.1" },
          ]}
          withLegend
          legendProps={{ verticalAlign: "top", align: "right", height: 36 }}
          gridAxis="y"
          strokeDasharray="0"
          barProps={{ radius: 2 }}
          tickLine="y"
          data-testid="history-chart"
          aria-hidden // the table below has the same numbers for screen readers
        />
        <Text size="sm" c="dimmed" data-testid="history-definition">
          Each bar is the warehouse at the end of that day ({data.time_zone} time): pallets in storage then, and the free
          locations left. Today's bar is measured now, so it matches the map. A pallet loaded and unloaded on the same
          day isn't counted.
        </Text>
        {/* Four short columns: fits a phone without sideways scrolling. */}
        <Table.ScrollContainer minWidth={0}>
          <Table withTableBorder verticalSpacing="sm" horizontalSpacing="md" captionSide="bottom" data-testid="history-table">
            <Table.Caption>Occupancy at the end of each day</Table.Caption>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Day</Table.Th>
                <Table.Th ta="right">Occupied</Table.Th>
                <Table.Th ta="right">Free</Table.Th>
                <Table.Th ta="right">Capacity</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((r) => (
                <Table.Tr key={r.date} data-date={r.date}>
                  <Table.Td>{r.day}</Table.Td>
                  <Table.Td ta="right" data-col="occupied">{r.occupied}</Table.Td>
                  <Table.Td ta="right" data-col="free">{r.free}</Table.Td>
                  <Table.Td ta="right" data-col="capacity">{r.capacity}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Stack>
    </Card>
  );
}

function Stock({ data }: { data: Dashboard }) {
  const [query, setQuery] = useState("");
  const rows = filterStock(data.pallets, query);
  return (
    <Card padding="lg">
      <Stack gap="sm">
        <Group justify="space-between" align="flex-end">
          <Title order={3} size="h4">Pallets in stock ({data.pallets.length})</Title>
          <TextInput
            label="Search"
            placeholder="Location, pallet, barcode, product…"
            leftSection={<IconSearch size={16} stroke={1.6} aria-hidden />}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
            w={{ base: "100%", sm: 280 }}
          />
        </Group>
        <Table.ScrollContainer minWidth={720}>
          <Table highlightOnHover withTableBorder verticalSpacing="sm" data-testid="stock-table">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Location</Table.Th>
                <Table.Th>Pallet</Table.Th>
                <Table.Th>Barcode</Table.Th>
                <Table.Th>Item / product</Table.Th>
                <Table.Th ta="right">Quantity</Table.Th>
                <Table.Th>Loaded at</Table.Th>
                <Table.Th>Loaded by</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((p) => (
                <Table.Tr key={p.id} data-pallet={p.pallet_number}>
                  {/* Codes stay on one line ("DEMO-001", not "DEMO-" / "001"); the table scrolls instead. */}
                  <Table.Td style={{ whiteSpace: "nowrap" }}>{p.location}</Table.Td>
                  <Table.Td style={{ whiteSpace: "nowrap" }}>{p.pallet_number}</Table.Td>
                  <Table.Td style={{ whiteSpace: "nowrap" }}>{p.barcode}</Table.Td>
                  <Table.Td>{p.product_name}</Table.Td>
                  <Table.Td ta="right">{p.quantity}</Table.Td>
                  <Table.Td>
                    <time dateTime={p.loaded_at}>{when(p.loaded_at)}</time>
                  </Table.Td>
                  <Table.Td>{p.loaded_by ?? "Unknown"}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        {rows.length === 0 && (
          <Text c="dimmed" data-testid="stock-empty">
            {data.pallets.length === 0 ? "The warehouse is empty." : `No pallet matches "${query.trim()}".`}
          </Text>
        )}
      </Stack>
    </Card>
  );
}

export function DashboardPage() {
  return (
    <div data-testid="page-dashboard">
      <DashboardContent />
    </div>
  );
}

function DashboardContent() {
  const { data, error, isPending, isError, refetch, isFetching } = useDashboard();
  if (isPending) {
    return (
      <Group>
        <Loader size="sm" />
        <Text c="dimmed">Loading the dashboard…</Text>
      </Group>
    );
  }
  if (!data) {
    return (
      <Stack maw={480}>
        <Alert color="red" title="Couldn't load the dashboard" data-testid="dashboard-error">
          {error?.message}
        </Alert>
        <Button onClick={() => void refetch()} loading={isFetching} w="fit-content">
          Try again
        </Button>
      </Stack>
    );
  }
  const { current, activity } = data;
  const days = data.history.length;
  return (
    <Stack gap="lg">
      <Group justify="space-between" align="center" wrap="wrap">
        <Title order={2}>Dashboard: warehouse {data.warehouse.name}</Title>
        <Text size="sm" c={isError ? "orange.8" : "dimmed"} role="status" data-testid="dashboard-updated">
          {isError ? `Can't refresh (${error.message}). ` : ""}Figures as of {when(data.generated_at)}
        </Text>
      </Group>
      <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing="sm">
        <StatCard label="Storage locations" value={current.capacity} testId="dash-capacity" />
        <StatCard label="Occupied" value={current.occupied} note={`${current.occupancy_percent}% full`} testId="dash-occupied" />
        <StatCard label="Free" value={current.free} testId="dash-free" />
        <StatCard label={`Loads, last ${days} days`} value={activity.loads} testId="dash-loads" />
        <StatCard label={`Unloads, last ${days} days`} value={activity.unloads} testId="dash-unloads" />
      </SimpleGrid>
      <History data={data} />
      <Stock data={data} />
    </Stack>
  );
}
