/**
 * Warehouse map page (all roles). Polls the API (see useWarehouseMap), so
 * changes from other sessions appear within seconds.
 *
 * If a refresh fails, the last map stays on screen with a warning saying how
 * old it is: a stale map shown as current could make someone load a pallet
 * into a cell that is no longer free (the API would refuse it anyway).
 *
 * Roles with `operate_stock` also get Load (header button, or "Load a pallet
 * here" on a free cell) and Unload (on an occupied cell's details). Others
 * don't see them, and the API refuses them anyway.
 */
import { Alert, Box, Button, Group, Loader, SimpleGrid, Stack, Text, Title } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";

import { useAuth } from "../auth/AuthContext.tsx";
import { hasCapability } from "../auth/user.ts";
import { StatCard } from "../components/ui.tsx";
import { CellDetails, type StockActions } from "../warehouse/CellDetails.tsx";
import { LoadDialog } from "../warehouse/LoadDialog.tsx";
import type { CellPallet } from "../warehouse/map.ts";
import { describeSelection, findCell, normaliseCode } from "../warehouse/selection.ts";
import type { Pallet } from "../warehouse/useStock.ts";
import { Legend, WarehouseGrid } from "../warehouse/WarehouseMap.tsx";
import { useWarehouseMap } from "../warehouse/useWarehouseMap.ts";
import mapClasses from "../warehouse/WarehouseMap.module.css";

const time = (ms: number) => new Date(ms).toLocaleTimeString();

export function WarehousePage() {
  return (
    <div data-testid="page-warehouse">
      <WarehouseContent />
    </div>
  );
}

/**
 * The selected cell lives in the URL (`?cell=B2`): a link opens the details
 * directly, and the browser's Back button closes them.
 */
function useSelectedCell() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const raw = params.get("cell");
  const selected = raw ? normaliseCode(raw) : null;

  function open(code: string) {
    // A new history entry, marked as ours, so closing can step back over it.
    setParams((p) => (p.set("cell", code), p), { state: { cellOpenedHere: true } });
  }

  function close() {
    if ((location.state as { cellOpenedHere?: boolean } | null)?.cellOpenedHere) {
      navigate(-1); // back to the map entry we came from: no duplicate history
    } else {
      setParams((p) => (p.delete("cell"), p), { replace: true }); // opened from a link
    }
  }

  return { selected, open, close };
}

function WarehouseContent() {
  const { data: map, error, isPending, isError, dataUpdatedAt, refetch, isFetching } = useWarehouseMap();
  const { selected, open, close } = useSelectedCell();
  const { user } = useAuth();
  const canOperate = hasCapability(user, "operate_stock");
  /** null: closed; otherwise the pre-selected destination ("" for none). */
  const [loadingInto, setLoadingInto] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // The pallet that was in the selected cell when it was opened, to notice
  // later changes (adjusted during render when the selection changes).
  const [seen, setSeen] = useState<{ code: string; pallet: CellPallet | null } | null>(null);
  if (map && selected && seen?.code !== selected) {
    setSeen({ code: selected, pallet: findCell(map, selected)?.pallet ?? null });
  } else if (!selected && seen !== null) {
    setSeen(null); // closed: reopening later starts fresh, so old changes aren't reported again
  }

  if (isPending) {
    return (
      <Group data-testid="map-loading">
        <Loader size="sm" />
        <Text c="dimmed">Loading the warehouse map…</Text>
      </Group>
    );
  }

  if (!map) {
    // Never loaded: nothing to show but the reason.
    return (
      <Stack maw={480}>
        <Alert color="red" title="Couldn't load the map" data-testid="map-error">
          {error?.message}
        </Alert>
        <Button onClick={() => void refetch()} loading={isFetching} w="fit-content">
          Try again
        </Button>
      </Stack>
    );
  }

  const actions: StockActions | null = canOperate
    ? {
        onLoadHere: (code) => {
          close();
          setDone(null);
          setLoadingInto(code);
        },
        onUnloaded: (pallet: Pallet) => {
          close();
          setDone(`Pallet ${pallet.pallet_number} was unloaded from ${pallet.location} and returned to A1.`);
        },
      }
    : null;

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="center" wrap="wrap">
        <Group gap="md" align="center">
          <Title order={2}>Warehouse {map.warehouse.name}</Title>
          {canOperate && (
            <Button
              leftSection={<IconPlus size={16} stroke={2} aria-hidden />}
              onClick={() => {
                setDone(null);
                setLoadingInto("");
              }}
            >
              Load pallet
            </Button>
          )}
        </Group>
        {isError ? (
          <Text size="sm" c="orange.8" data-testid="map-stale" role="status">
            Can't refresh ({error.message}). Showing the map from {time(dataUpdatedAt)}.
          </Text>
        ) : (
          <Group gap={6} wrap="nowrap">
            <Box w={7} h={7} bg="green.6" style={{ borderRadius: "50%" }} aria-hidden />
            <Text size="sm" c="dimmed" data-testid="map-updated">
              Updated {time(dataUpdatedAt)}
            </Text>
          </Group>
        )}
      </Group>

      {done && (
        <Alert color="green" withCloseButton onClose={() => setDone(null)} role="status" data-testid="stock-success" closeButtonLabel="Dismiss">
          {done}
        </Alert>
      )}

      <SimpleGrid cols={3} spacing="sm" maw={720}>
        <StatCard label="Storage locations" value={map.summary.storage_total} testId="count-total" />
        <StatCard label="Occupied" value={map.summary.occupied} testId="count-occupied" />
        <StatCard label="Free" value={map.summary.free} testId="count-free" />
      </SimpleGrid>

      <div className={mapClasses.frame}>
        <Legend />
        <WarehouseGrid map={map} selected={selected} onSelect={open} />
      </div>
      <CellDetails
        selection={selected ? describeSelection(map, selected, seen?.code === selected ? seen.pallet : null) : null}
        onClose={close}
        actions={actions}
      />
      {canOperate && (
        <LoadDialog
          opened={loadingInto !== null}
          initialLocation={loadingInto || null}
          map={map}
          onClose={() => setLoadingInto(null)}
          onLoaded={(pallet) => {
            setLoadingInto(null);
            setDone(`Pallet ${pallet.pallet_number} was loaded into ${pallet.location}.`);
          }}
        />
      )}
    </Stack>
  );
}
