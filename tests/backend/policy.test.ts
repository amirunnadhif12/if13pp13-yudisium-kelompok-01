import assert from "node:assert/strict";
import test from "node:test";
import { authUser, canAccessDocument, canMonitorApplicants, canReviewDocument, canSubmitApplication, verifierUnits } from "../../src/server/auth/policy";

const student = (id: string, nim: string | null = null) =>
  authUser({ id, role: "mahasiswa", verifierUnit: null, nim, studyProgramCode: nim ? "TEST" : null, name: "Ayu", email: "ayu@example.test" });

test("student scope uses the stored owner, onboarding gates submission", () => {
  const user = student("1");
  assert.equal(canAccessDocument(user, { ownerId: "1", unit: "keuangan" }), true);
  assert.equal(canAccessDocument(user, { ownerId: "2", unit: "keuangan" }), false);
  assert.equal(canSubmitApplication(user, "1"), false);
  assert.equal(canReviewDocument(user, { ownerId: "1", unit: "keuangan" }), false);
  assert.equal(canSubmitApplication(student("1", "0001"), "1"), true);
  assert.equal(canSubmitApplication(student("1", "0001"), "2"), false);
  assert.equal(canMonitorApplicants(user), false);
});

test("all verifier units are isolated and Kaprodi also checks the trusted program assignment", () => {
  for (const unit of verifierUnits) {
    const user = authUser({ id: unit, role: "verifikator", verifierUnit: unit, nim: null, studyProgramCode: null, name: "Verifikator", email: "unit@example.test" });
    for (const assigned of verifierUnits) {
      const resource = { ownerId: "student", unit: assigned, studyProgramCode: "IF" };
      assert.equal(canAccessDocument(user, resource, "IF"), unit === assigned);
      assert.equal(canReviewDocument(user, resource, "IF"), unit === assigned);
    }
    if (unit === "kaprodi") {
      assert.equal(canAccessDocument(user, { ownerId: "student", unit, studyProgramCode: "IF" }), false);
      assert.equal(canAccessDocument(user, { ownerId: "student", unit, studyProgramCode: "IF" }, "OTHER"), false);
    }
    assert.equal(canMonitorApplicants(user), false);
  }
});

test("admin may operate across document and applicant scopes", () => {
  const admin = authUser({ id: "admin", role: "admin", verifierUnit: null, nim: null, studyProgramCode: null, name: "Admin", email: "admin@example.test" });
  assert.equal(canMonitorApplicants(admin), true);
  const resource = { ownerId: "1", unit: "akademik" } as const;
  assert.equal(canAccessDocument(admin, resource), true);
  assert.equal(canReviewDocument(admin, resource), true);
  assert.equal(canSubmitApplication(admin, resource.ownerId), true);
});
