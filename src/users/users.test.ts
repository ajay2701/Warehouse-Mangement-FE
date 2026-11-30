import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";

import { ApiError, BAD_RESPONSE } from "../api/client.ts";
import {
  allowedActions, EMPTY_CREATE_FORM, EMPTY_PASSWORD_FORM, filterUsers, parseUsers, passwordPath, placeCreateError,
  placePasswordError, roleChoices, toCreateRequest, toPasswordRequest, userPath, validateCreateForm,
  validatePasswordForm, type ManagedUser,
} from "./users.ts";

beforeEach(() => mock.method(console, "error", () => {}));
afterEach(() => mock.restoreAll());

const user = (over: Partial<ManagedUser> = {}): ManagedUser => ({
  id: 7, username: "alice", role: "technician", role_label: "Technician", is_active: true,
  last_login: null, date_joined: "2026-11-29T10:00:00Z", ...over,
});
const isBad = (e: unknown) => e instanceof ApiError && e.code === BAD_RESPONSE;

describe("parseUsers", () => {
  test("a good answer is kept as is, in the API's order", () => {
    const users = [user(), user({ id: 8, username: "bob", is_active: false, last_login: "2026-11-29T11:00:00Z" })];
    assert.deepEqual(parseUsers({ users }), users);
    assert.deepEqual(parseUsers({ users: [] }), []);
  });

  test("extra fields from the API are dropped (nothing unexpected reaches the page)", () => {
    assert.deepEqual(parseUsers({ users: [{ ...user(), password: "x" }] }), [user()]);
  });

  test("broken answers are refused, not shown half-filled", () => {
    for (const body of [
      null, {}, { users: {} },
      { users: [{ ...user(), id: "7" }] },
      { users: [{ ...user(), username: "" }] },
      { users: [{ ...user(), role_label: "" }] },
      { users: [{ ...user(), is_active: "yes" }] },
      { users: [{ ...user(), last_login: 5 }] },
      { users: [{ ...user(), date_joined: undefined }] },
    ]) {
      assert.throws(() => parseUsers(body), isBad, JSON.stringify(body));
    }
  });
});

test("paths", () => {
  assert.equal(userPath(12), "/api/users/12/");
  assert.equal(passwordPath(12), "/api/users/12/password/");
});

describe("roleChoices", () => {
  test("the three roles", () => {
    assert.deepEqual(roleChoices().map((r) => r.value), ["technician", "auditor", "admin"]);
  });

  test("a role the UI doesn't know is still listed, with the API's label, so the select isn't blank", () => {
    assert.deepEqual(roleChoices(user({ role: "supervisor", role_label: "Supervisor" }))[0], { value: "supervisor", label: "Supervisor" });
    assert.equal(roleChoices(user()).length, 3);
  });
});

describe("allowedActions", () => {
  test("someone else, active: change role, set password, deactivate", () => {
    assert.deepEqual(allowedActions(user(), 1), { isSelf: false, changeRole: true, deactivate: true, reactivate: false, setPassword: true });
  });

  test("someone else, deactivated: reactivate instead of deactivate; password can still be set", () => {
    assert.deepEqual(allowedActions(user({ is_active: false }), 1), { isSelf: false, changeRole: true, deactivate: false, reactivate: true, setPassword: true });
  });

  test("yourself: no role change, no deactivate (so an admin always remains)", () => {
    assert.deepEqual(allowedActions(user({ id: 1, role: "admin" }), 1), { isSelf: true, changeRole: false, deactivate: false, reactivate: false, setPassword: true });
  });
});

test("filterUsers: by username or role, ignoring case and spaces", () => {
  const users = [user(), user({ id: 8, username: "Bob", role: "auditor", role_label: "Auditor" })];
  assert.deepEqual(filterUsers(users, "  ").map((u) => u.id), [7, 8]);
  assert.deepEqual(filterUsers(users, "bOB").map((u) => u.id), [8]);
  assert.deepEqual(filterUsers(users, "techn").map((u) => u.id), [7]);
  assert.deepEqual(filterUsers(users, "zzz"), []);
});

describe("create form", () => {
  const good = { username: " carol ", role: "auditor", password: "a long pass phrase", repeat: "a long pass phrase" };

  test("complete: no errors, username trimmed, password sent exactly as typed", () => {
    assert.deepEqual(validateCreateForm(good), {});
    assert.deepEqual(toCreateRequest(good), { username: "carol", role: "auditor", password: "a long pass phrase" });
    assert.equal(toCreateRequest({ ...good, password: " pw " }).password, " pw ");
  });

  test("empty: every required input says so (repeat waits for a password)", () => {
    assert.deepEqual(validateCreateForm(EMPTY_CREATE_FORM), {
      username: "Username is required.", role: "Choose a role.", password: "Password is required.",
    });
    assert.equal(validateCreateForm({ ...good, username: "   " }).username, "Username is required.");
  });

  test("the two passwords must match exactly (a trailing space counts)", () => {
    assert.deepEqual(validateCreateForm({ ...good, repeat: "a long pass phrase " }), { repeat: "The two passwords are not the same." });
    assert.deepEqual(validateCreateForm({ ...good, repeat: "" }), { repeat: "The two passwords are not the same." });
  });

  test("API errors land on username / password, or above the form", () => {
    const dup = new ApiError("username: exists", 400, "invalid", "username", { username: ["A user with that username already exists."] });
    assert.deepEqual(placeCreateError(dup).fields, { username: "A user with that username already exists." });
    const weak = new ApiError("x", 400, "invalid", "password", { password: ["Too short.", "Too common."] });
    assert.deepEqual(placeCreateError(weak), { fields: { password: "Too short. Too common." }, form: null });
    const denied = new ApiError("Only admins can manage users.", 403, "http_403");
    assert.deepEqual(placeCreateError(denied), { fields: {}, form: "Only admins can manage users." });
  });
});

describe("password form", () => {
  const good = { current_password: "", password: "new pass phrase", repeat: "new pass phrase" };

  test("someone else's: only the new password, no current one asked or sent", () => {
    assert.deepEqual(validatePasswordForm(good, false), {});
    assert.deepEqual(toPasswordRequest({ ...good, current_password: "ignored" }, false), { password: "new pass phrase" });
  });

  test("your own: the current password is required and sent", () => {
    assert.deepEqual(validatePasswordForm(good, true), { current_password: "Enter your current password." });
    const mine = { ...good, current_password: "old one" };
    assert.deepEqual(validatePasswordForm(mine, true), {});
    assert.deepEqual(toPasswordRequest(mine, true), { password: "new pass phrase", current_password: "old one" });
  });

  test("empty and mismatched", () => {
    assert.deepEqual(validatePasswordForm(EMPTY_PASSWORD_FORM, false), { password: "New password is required." });
    assert.deepEqual(validatePasswordForm({ ...good, repeat: "other" }, false), { repeat: "The two passwords are not the same." });
  });

  test("a wrong current password lands on that input", () => {
    const wrong = new ApiError("Enter your current password to change it.", 400, "wrong_password", "current_password");
    assert.deepEqual(placePasswordError(wrong).fields, { current_password: "Enter your current password to change it." });
  });
});
