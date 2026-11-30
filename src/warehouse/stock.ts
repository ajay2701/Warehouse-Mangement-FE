/**
 * Load form rules and API error mapping (pure, unit-tested).
 *
 * The browser checks only what it can know for sure: every field filled in,
 * quantity a whole number from 1, destination currently free on the map.
 * Everything else (length limits, the largest quantity, duplicates, a cell
 * taken a moment ago) is decided by the API, which is the one place those
 * rules live; its message is shown on the field it names.
 */

import type { ApiError } from "../api/client.ts";
import { placeApiError as placeFieldErrors } from "../api/fieldErrors.ts";
import type { WarehouseMap } from "./map.ts";

export const LOAD_FIELDS = ["pallet_number", "barcode", "product_name", "quantity", "location"] as const;
export type LoadField = (typeof LOAD_FIELDS)[number];

/** What the form holds: raw text, exactly as typed. */
export type LoadForm = Record<LoadField, string>;

export const EMPTY_LOAD_FORM: LoadForm = { pallet_number: "", barcode: "", product_name: "", quantity: "", location: "" };

export const LABELS: Record<LoadField, string> = {
  pallet_number: "Pallet number",
  barcode: "Barcode",
  product_name: "Item / product name",
  quantity: "Quantity",
  location: "Destination location",
};

export type FormErrors = Partial<Record<LoadField, string>>;

/** Storage cells that are free right now, in map order (row, then column). */
export function freeLocations(map: WarehouseMap): string[] {
  return map.cells.filter((c) => c.state === "free").map((c) => c.code);
}

export function validateLoadForm(form: LoadForm, map: WarehouseMap | undefined): FormErrors {
  const errors: FormErrors = {};
  for (const field of LOAD_FIELDS) {
    if (!form[field].trim()) errors[field] = `${LABELS[field]} is required.`;
  }
  const quantity = form.quantity.trim();
  if (quantity && !/^\d+$/.test(quantity)) errors.quantity = "Quantity must be a whole number.";
  else if (quantity && Number(quantity) < 1) errors.quantity = "Quantity must be at least 1.";

  const location = form.location.trim().toUpperCase();
  if (location && map && !freeLocations(map).includes(location)) {
    errors.location = `${location} is no longer free. Choose another location.`;
  }
  return errors;
}

/** The request body. Text is trimmed (the API would do the same); quantity becomes a number. */
export function toLoadRequest(form: LoadForm) {
  return {
    pallet_number: form.pallet_number.trim(),
    barcode: form.barcode.trim(),
    product_name: form.product_name.trim(),
    quantity: Number(form.quantity.trim()),
    location: form.location.trim().toUpperCase(),
  };
}

/** Where to show an API error: on the input it names, or above the form (see api/fieldErrors.ts). */
export function placeApiError(error: ApiError): { fields: FormErrors; form: string | null } {
  return placeFieldErrors(error, LOAD_FIELDS);
}
