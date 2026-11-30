/**
 * Where to show an API error in a form: on the inputs it names, or above the
 * form when it isn't about one of them (network down, no permission, ...).
 * Pure, unit-tested; used by every form (load, users).
 */

import type { ApiError } from "./client.ts";

export type PlacedErrors<F extends string> = { fields: Partial<Record<F, string>>; form: string | null };

/**
 * `fields` are the form's inputs. When the API lists several messages for one
 * input (a weak password fails several rules), all of them are shown.
 */
export function placeApiError<F extends string>(error: ApiError, fields: readonly F[]): PlacedErrors<F> {
  const placed: Partial<Record<F, string>> = {};
  const isField = (name: string | null): name is F => name !== null && (fields as readonly string[]).includes(name);
  for (const [name, messages] of Object.entries(error.fieldErrors)) {
    if (isField(name) && messages.length) placed[name] = messages.join(" ");
  }
  if (isField(error.field) && !placed[error.field]) placed[error.field] = error.message;
  return { fields: placed, form: Object.keys(placed).length ? null : error.message };
}
