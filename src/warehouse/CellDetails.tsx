/**
 * Details of the selected cell, in a drawer: from the right on wide screens,
 * from the bottom on phones. The drawer traps focus while open, closes on
 * Escape, and gives focus back to the cell that opened it.
 *
 * The content comes from the polled map (see selection.ts), so it stays
 * current and says so when another session changes the cell.
 */
import { Alert, Badge, Button, Drawer, Group, Paper, Stack, Table, Text } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useState, type ReactNode } from "react";

import { ApiError } from "../api/client.ts";
import { useUnloadPallet, type Pallet } from "./useStock.ts";

import type { CellPallet, MapCell } from "./map.ts";
import type { Selection } from "./selection.ts";

const when = (iso: string) => new Date(iso).toLocaleString();

function PalletTable({ pallet }: { pallet: CellPallet }) {
  const rows: [string, string, ReactNode][] = [
    ["pallet_number", "Pallet number", pallet.pallet_number],
    ["barcode", "Barcode", pallet.barcode],
    ["product_name", "Item / product", pallet.product_name],
    ["quantity", "Quantity", pallet.quantity],
    ["loaded_at", "Loaded at", <time dateTime={pallet.loaded_at}>{when(pallet.loaded_at)}</time>],
    ["loaded_by", "Loaded by", pallet.loaded_by ?? "Unknown"],
  ];
  return (
    <Table variant="vertical" layout="fixed" withTableBorder data-testid="pallet-details">
      <Table.Tbody>
        {rows.map(([key, label, value]) => (
          <Table.Tr key={key}>
            <Table.Th w="40%">{label}</Table.Th>
            <Table.Td data-testid={`detail-${key}`} style={{ overflowWrap: "anywhere" }}>
              {value}
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

/** Stock actions, shown only to roles that may load and unload. */
export interface StockActions {
  onLoadHere: (code: string) => void;
  onUnloaded: (pallet: Pallet) => void;
}

/** Asks before unloading: the pallet leaves stock, which can't be undone from here. */
function UnloadAction({ cell, pallet, onUnloaded }: { cell: MapCell; pallet: CellPallet; onUnloaded: StockActions["onUnloaded"] }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unload = useUnloadPallet();

  async function confirm() {
    setError(null);
    try {
      onUnloaded(await unload.mutateAsync(pallet.id));
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      setError(e.message); // e.g. already unloaded in another session; the map refreshes either way
      setConfirming(false);
    }
  }

  return (
    <Stack gap="xs">
      {error && (
        <Alert color="red" role="alert" data-testid="unload-error">
          {error}
        </Alert>
      )}
      {confirming ? (
        <Paper withBorder p="sm" data-testid="unload-confirm">
          <Text size="sm" mb="sm">
            Unload pallet <b>{pallet.pallet_number}</b> from {cell.code}? The shuttle brings it back to A1 and it leaves
            warehouse stock.
          </Text>
          <Group>
            <Button color="red" onClick={() => void confirm()} loading={unload.isPending}>
              Unload pallet
            </Button>
            <Button variant="default" onClick={() => setConfirming(false)} disabled={unload.isPending}>
              Cancel
            </Button>
          </Group>
        </Paper>
      ) : (
        <Button color="red" variant="light" onClick={() => setConfirming(true)} w="fit-content">
          Unload
        </Button>
      )}
    </Stack>
  );
}

function Body({ selection, actions }: { selection: Selection; actions: StockActions | null }) {
  switch (selection.kind) {
    case "missing":
      return (
        <Alert color="gray" data-testid="cell-missing">
          There is no location {selection.code} on this map.
        </Alert>
      );
    case "transfer_point":
      return (
        <Text data-testid="cell-transfer-info">
          The transfer point. Pallets are put together here and the shuttle takes them to a storage location, or brings
          them back here when they are unloaded. Nothing is stored at {selection.cell.code}.
        </Text>
      );
    case "free":
      return (
        <Stack>
          {selection.unloaded && (
            <Alert color="orange" data-testid="cell-changed" role="status">
              Pallet {selection.unloaded.pallet_number} was unloaded from here in another session.
            </Alert>
          )}
          <Text data-testid="cell-free-info">This storage location is free.</Text>
          {actions && (
            <Button onClick={() => actions.onLoadHere(selection.cell.code)} w="fit-content">
              Load a pallet here
            </Button>
          )}
        </Stack>
      );
    case "occupied":
      return (
        <Stack>
          {selection.replaced && (
            <Alert color="orange" data-testid="cell-changed" role="status">
              Pallet {selection.replaced.pallet_number} was unloaded in another session; this is the pallet stored here
              now.
            </Alert>
          )}
          <PalletTable pallet={selection.pallet} />
          {actions && (
            // keyed by pallet: a different pallet here means a fresh confirmation
            <UnloadAction key={selection.pallet.id} cell={selection.cell} pallet={selection.pallet} onUnloaded={actions.onUnloaded} />
          )}
        </Stack>
      );
  }
}

const BADGE: Record<Exclude<Selection["kind"], "missing">, [string, string]> = {
  transfer_point: ["blue", "Transfer point"],
  free: ["green", "Free"],
  occupied: ["red", "Occupied"],
};

interface Props {
  selection: Selection | null;
  onClose: () => void;
  /** null when the user's role can't load or unload (the API refuses it too). */
  actions: StockActions | null;
}

export function CellDetails({ selection, onClose, actions }: Props) {
  const narrow = useMediaQuery("(max-width: 36em)");
  const code = selection ? (selection.kind === "missing" ? selection.code : selection.cell.code) : "";
  return (
    <Drawer
      opened={selection !== null}
      onClose={onClose}
      position={narrow ? "bottom" : "right"}
      size="md"
      // Phones: only as tall as the details (Mantine's size="auto" becomes
      // full height), so the map stays visible above. Still capped at the screen.
      styles={narrow ? { content: { height: "auto", flex: "0 0 auto" } } : undefined}
      // Without a name, a screen reader announces just "button".
      closeButtonProps={{ "aria-label": "Close details" }}
      title={
        <Group gap="sm">
          <Text fw={700} size="lg">
            Location {code}
          </Text>
          {selection && selection.kind !== "missing" && (
            <Badge color={BADGE[selection.kind][0]} variant="light" data-testid="cell-details-state">
              {BADGE[selection.kind][1]}
            </Badge>
          )}
        </Group>
      }
      data-testid="cell-details"
    >
      {selection && <Body selection={selection} actions={actions} />}
    </Drawer>
  );
}
