/**
 * Load a pallet: palletised at A1, then the shuttle takes it to the chosen
 * free location. The destination list is the live list of free cells from
 * the polled map, so a cell taken by someone else drops out of it.
 */
import { Alert, Button, Group, Modal, Select, SimpleGrid, Stack, Text, TextInput } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useState, type FormEvent } from "react";

import { ApiError, NETWORK_ERROR, TIMEOUT_ERROR } from "../api/client.ts";
import type { WarehouseMap } from "./map.ts";
import { EMPTY_LOAD_FORM, freeLocations, LABELS, placeApiError, toLoadRequest, validateLoadForm, type FormErrors, type LoadField, type LoadForm } from "./stock.ts";
import { useLoadPallet, type Pallet } from "./useStock.ts";

interface Props {
  opened: boolean;
  /** Pre-selected destination (when opened from a free cell). */
  initialLocation: string | null;
  map: WarehouseMap;
  onClose: () => void;
  onLoaded: (pallet: Pallet) => void;
}

export function LoadDialog({ opened, initialLocation, map, onClose, onLoaded }: Props) {
  const narrow = useMediaQuery("(max-width: 36em)");
  return (
    <Modal opened={opened} onClose={onClose} title="Load pallet" fullScreen={narrow} size="md" closeButtonProps={{ "aria-label": "Close" }}>
      {/* Mounted only while open, so every opening starts with a fresh form. */}
      {opened && <LoadFormBody initialLocation={initialLocation} map={map} onCancel={onClose} onLoaded={onLoaded} />}
    </Modal>
  );
}

function LoadFormBody({ initialLocation, map, onCancel, onLoaded }: Omit<Props, "opened" | "onClose"> & { onCancel: () => void }) {
  const [form, setForm] = useState<LoadForm>({ ...EMPTY_LOAD_FORM, location: initialLocation ?? "" });
  const [errors, setErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const load = useLoadPallet();
  const free = freeLocations(map);

  // The chosen cell can be taken by another session while the form is open:
  // say so on the field right away (the map keeps polling).
  const liveLocationError = validateLoadForm(form, map).location;
  const locationError = errors.location ?? (form.location && liveLocationError ? liveLocationError : undefined);

  function set(field: LoadField, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined })); // the user is fixing it
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (load.isPending) return; // no double submit
    const found = validateLoadForm(form, map);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return;
    try {
      onLoaded(await load.mutateAsync(toLoadRequest(form)));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const placed = placeApiError(error);
      setErrors(placed.fields);
      const unsure = error.code === NETWORK_ERROR || error.code === TIMEOUT_ERROR;
      // The request may have reached the server before the connection failed.
      setFormError(unsure ? `${error.message} The map has been refreshed: check whether the pallet was loaded before trying again.` : placed.form);
    }
  }

  const text = (field: Exclude<LoadField, "location">, extra: Record<string, unknown> = {}) => (
    <TextInput
      label={LABELS[field]}
      name={field}
      value={form[field]}
      onChange={(e) => set(field, e.currentTarget.value)}
      error={errors[field]}
      disabled={load.isPending}
      withAsterisk
      {...extra}
    />
  );

  return (
    <form onSubmit={onSubmit} noValidate data-testid="load-form">
      <Stack>
        <Text size="sm" c="dimmed">
          The pallet is put together at A1, then the shuttle takes it to the destination.
        </Text>
        {formError && (
          <Alert color="red" role="alert" data-testid="load-error">
            {formError}
          </Alert>
        )}
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="md">
          {text("pallet_number", { autoFocus: true })}
          {text("quantity", { inputMode: "numeric" })}
        </SimpleGrid>
        {text("barcode")}
        {text("product_name")}
        <Select
          label={LABELS.location}
          name="location"
          placeholder={free.length ? "Choose a free location" : "No free locations"}
          data={form.location && !free.includes(form.location) ? [form.location, ...free] : free}
          value={form.location || null}
          onChange={(value) => set("location", value ?? "")}
          error={locationError}
          disabled={load.isPending}
          searchable
          withAsterisk
          nothingFoundMessage="No free location with that code"
          comboboxProps={{ withinPortal: true }}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel} disabled={load.isPending}>
            Cancel
          </Button>
          <Button type="submit" loading={load.isPending}>
            Load pallet
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
