import assert from "node:assert/strict";
import test from "node:test";
import { adminDashboardQuery } from "../../src/server/auth/admin-dashboard";

test("dashboard period ID is optional and rejects empty, NUL and oversized values", () => {
  assert.deepEqual(adminDashboardQuery.parse({}), {});
  assert.deepEqual(adminDashboardQuery.parse({ periodId: "  period-1  " }), { periodId: "period-1" });
  for (const periodId of ["", "  ", "\0", "a".repeat(129)]) {
    assert.equal(adminDashboardQuery.safeParse({ periodId }).success, false);
  }
});
