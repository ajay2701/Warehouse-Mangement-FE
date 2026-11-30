import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { ApiError } from "./client.ts";
import { placeApiError } from "./fieldErrors.ts";

const FIELDS = ["username", "password"] as const;

describe("placeApiError", () => {
  test("an error about one input lands on it", () => {
    const error = new ApiError("username: taken", 400, "invalid", "username", { username: ["A user with that username already exists."] });
    assert.deepEqual(placeApiError(error, FIELDS), { fields: { username: "A user with that username already exists." }, form: null });
  });

  test("every message for one input is shown (a weak password fails several rules)", () => {
    const error = new ApiError("x", 400, "invalid", "password", { password: ["This password is too short.", "This password is too common."] });
    assert.equal(placeApiError(error, FIELDS).fields.password, "This password is too short. This password is too common.");
  });

  test("only `field` and `detail`, no `errors` list: detail goes on that input", () => {
    const error = new ApiError("Enter your current password.", 400, "wrong_password", "password", {});
    assert.deepEqual(placeApiError(error, FIELDS).fields, { password: "Enter your current password." });
  });

  test("inputs the form doesn't have, or no input at all: shown above the form", () => {
    for (const error of [
      new ApiError("Send role and/or is_active.", 400, "invalid", "non_field_errors", { non_field_errors: ["Send role and/or is_active."] }),
      new ApiError("Only admins can manage users.", 403, "http_403"),
      new ApiError("Can't reach the server.", 0, "network"),
    ]) {
      assert.deepEqual(placeApiError(error, FIELDS), { fields: {}, form: error.message });
    }
  });

  test("an empty message list for an input doesn't blank it out", () => {
    const error = new ApiError("password: bad", 400, "invalid", "password", { password: [] });
    assert.deepEqual(placeApiError(error, FIELDS).fields, { password: "password: bad" });
  });
});
