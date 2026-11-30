import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { ApiError } from "./client.ts";
import { shouldRetry } from "./queries.ts";

describe("shouldRetry", () => {
  test("network, timeout and 5xx: retried twice, then given up", () => {
    for (const error of [new ApiError("x", 0, "network"), new ApiError("x", 0, "timeout"), new ApiError("x", 502, "http_502")]) {
      assert.equal(shouldRetry(0, error), true, error.code);
      assert.equal(shouldRetry(1, error), true, error.code);
      assert.equal(shouldRetry(2, error), false, error.code);
    }
  });

  test("4xx is never retried (asking again won't change the answer)", () => {
    for (const status of [400, 401, 403, 404, 409, 429]) {
      assert.equal(shouldRetry(0, new ApiError("x", status, `http_${status}`)), false, String(status));
    }
  });
});
