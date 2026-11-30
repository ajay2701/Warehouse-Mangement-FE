/**
 * User administration: API shapes, form rules and what an admin may do to
 * each user (pure, unit-tested).
 *
 * The browser checks only what it can know for sure: required inputs filled
 * in, and the two password entries the same. Username characters, password
 * strength and duplicate usernames are decided by the API, the one place
 * those rules live; its messages are shown on the input they name.
 */

import { ApiError, BAD_RESPONSE } from "../api/client.ts";
import { placeApiError, type PlacedErrors } from "../api/fieldErrors.ts";

export const USERS_PATH = "/api/users/";
export const userPath = (id: number) => `/api/users/${id}/`;
export const passwordPath = (id: number) => `/api/users/${id}/password/`;

/**
 * The roles an admin can give, as accounts/models.py defines them. The API
 * refuses any other value. What each role may do is decided by the API (the
 * text here is only a reminder for the admin choosing).
 */
export const ROLE_OPTIONS = [
  { value: "technician", label: "Technician", help: "loads and unloads pallets" },
  { value: "auditor", label: "Auditor", help: "read-only, with the dashboard" },
  { value: "admin", label: "Admin", help: "everything, including users" },
] as const;

export interface ManagedUser {
  id: number;
  username: string;
  role: string;
  /** The API's name for the role, shown as is (so a new role still reads right). */
  role_label: string;
  is_active: boolean;
  last_login: string | null;
  date_joined: string;
}

function bad(why: string): never {
  console.error(`Unexpected users response: ${why}`);
  throw new ApiError("The server sent an unexpected response.", 200, BAD_RESPONSE);
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function parseManagedUser(u: unknown): ManagedUser {
  if (!isObject(u) || typeof u.id !== "number" || typeof u.username !== "string" || !u.username) bad("user needs id and username");
  if (typeof u.role !== "string" || typeof u.role_label !== "string" || !u.role_label) bad(`user ${u.username} needs a role`);
  if (typeof u.is_active !== "boolean") bad(`user ${u.username} needs is_active`);
  if (u.last_login !== null && typeof u.last_login !== "string") bad(`user ${u.username}: last_login`);
  if (typeof u.date_joined !== "string") bad(`user ${u.username}: date_joined`);
  return {
    id: u.id, username: u.username, role: u.role, role_label: u.role_label,
    is_active: u.is_active, last_login: u.last_login as string | null, date_joined: u.date_joined,
  };
}

export function parseUsers(body: unknown): ManagedUser[] {
  if (!isObject(body) || !Array.isArray(body.users)) bad("missing users");
  return (body.users as unknown[]).map(parseManagedUser);
}

/** Role choices for a user: the known roles, plus theirs if the UI doesn't know it. */
export function roleChoices(user?: Pick<ManagedUser, "role" | "role_label">): { value: string; label: string }[] {
  const known = ROLE_OPTIONS.map(({ value, label }) => ({ value, label }));
  if (user && !known.some((r) => r.value === user.role)) return [{ value: user.role, label: user.role_label }, ...known];
  return known;
}

/**
 * What the logged-in admin may do to `user`. Your own account can't be
 * deactivated or lose its admin role (the API refuses too), so there is
 * always at least one admin.
 */
export function allowedActions(user: ManagedUser, myId: number) {
  const isSelf = user.id === myId;
  return {
    isSelf,
    changeRole: !isSelf,
    deactivate: !isSelf && user.is_active,
    reactivate: !user.is_active,
    setPassword: true,
  };
}

/** Search by username or role, ignoring case. */
export function filterUsers(users: ManagedUser[], query: string): ManagedUser[] {
  const q = query.trim().toLowerCase();
  if (!q) return users;
  return users.filter((u) => u.username.toLowerCase().includes(q) || u.role_label.toLowerCase().includes(q));
}

// --- Create user -------------------------------------------------------------

export const CREATE_FIELDS = ["username", "role", "password", "repeat"] as const;
export type CreateField = (typeof CREATE_FIELDS)[number];
export type CreateForm = Record<CreateField, string>;
export const EMPTY_CREATE_FORM: CreateForm = { username: "", role: "", password: "", repeat: "" };
export type CreateErrors = Partial<Record<CreateField, string>>;

const MISMATCH = "The two passwords are not the same.";

export function validateCreateForm(form: CreateForm): CreateErrors {
  const errors: CreateErrors = {};
  if (!form.username.trim()) errors.username = "Username is required.";
  if (!form.role) errors.role = "Choose a role.";
  // Passwords are never trimmed: a space is part of a password.
  if (!form.password) errors.password = "Password is required.";
  if (form.password && form.repeat !== form.password) errors.repeat = MISMATCH;
  return errors;
}

export function toCreateRequest(form: CreateForm) {
  return { username: form.username.trim(), role: form.role, password: form.password };
}

export const placeCreateError = (error: ApiError): PlacedErrors<CreateField> => placeApiError(error, CREATE_FIELDS);

// --- Set password ------------------------------------------------------------

export const PASSWORD_FIELDS = ["current_password", "password", "repeat"] as const;
export type PasswordField = (typeof PASSWORD_FIELDS)[number];
export type PasswordForm = Record<PasswordField, string>;
export const EMPTY_PASSWORD_FORM: PasswordForm = { current_password: "", password: "", repeat: "" };
export type PasswordErrors = Partial<Record<PasswordField, string>>;

/** `isSelf`: changing your own password also needs your current one (the API checks it). */
export function validatePasswordForm(form: PasswordForm, isSelf: boolean): PasswordErrors {
  const errors: PasswordErrors = {};
  if (isSelf && !form.current_password) errors.current_password = "Enter your current password.";
  if (!form.password) errors.password = "New password is required.";
  if (form.password && form.repeat !== form.password) errors.repeat = MISMATCH;
  return errors;
}

export function toPasswordRequest(form: PasswordForm, isSelf: boolean) {
  return isSelf ? { password: form.password, current_password: form.current_password } : { password: form.password };
}

export const placePasswordError = (error: ApiError): PlacedErrors<PasswordField> => placeApiError(error, PASSWORD_FIELDS);
