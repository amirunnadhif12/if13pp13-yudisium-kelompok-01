import assert from "node:assert/strict";
import { test } from "node:test";
import { deriveApplicationProgress, normalizeUnitReviews, type ApplicationUnitStatus } from "../../src/lib/admin-applications";
import { VERIFIER_UNITS, type VerifierUnit } from "../../src/lib/auth-types";
import type { StudentApplicationOverview, StudentDraftDocument, StudentOpenPeriod, StudentSubmittedApplication } from "../../src/lib/student-applications";
import { daysLeft, deadlineText, draftProgress, fullDaysBetween, recentActivities, studentNextStep } from "../../src/lib/student-home";

const item = (name: string) => ({ name, instructions: "PDF" });
const draft = (unit: VerifierUnit, requirementIndex: number): StudentDraftDocument => ({
  id: `${unit}-${requirementIndex}`, unit, requirementIndex, requirementName: "x", fileName: "x.pdf",
  mimeType: "application/pdf", sizeBytes: 10, uploadedAt: "2027-01-01T00:00:00.000Z",
});
const period = (id: string, change: Partial<StudentOpenPeriod> = {}): StudentOpenPeriod => ({
  id, code: id, name: id, startsAt: null, endsAt: null, alreadySubmitted: false, drafts: [],
  requirements: { perpustakaan: [item("A"), item("B")], keuangan: [item("C")] }, ...change,
});
function application(id: string, status: ApplicationUnitStatus | "campur", canRevise = true): StudentSubmittedApplication {
  const units = normalizeUnitReviews([]).map((review, index) => ({
    ...review, status: status === "campur" ? (["ditolak", "disetujui", "menunggu"] as const)[index % 3] : status,
  }));
  return {
    id, periodId: id, periodCode: id, periodName: id, periodEndsAt: null, canRevise, submittedAt: "2027-01-01T00:00:00.000Z",
    completedAt: status === "disetujui" ? "2027-01-05T00:00:00.000Z" : null, requirementsSnapshot: {},
    progress: deriveApplicationProgress(units), units, documents: [], rejectedRequirements: [], activities: [],
  };
}
const overview = (change: Partial<StudentApplicationOverview>): StudentApplicationOverview => ({
  isOpen: Boolean(change.openPeriods?.length), openPeriods: [], upcomingPeriod: null, closedDrafts: [], applications: [], ...change,
});
const kind = (change: Partial<StudentApplicationOverview>) => studentNextStep(overview(change)).kind;

test("Every condition of the student gives one next step", () => {
  const full = [draft("perpustakaan", 0), draft("perpustakaan", 1), draft("keuangan", 0)];
  assert.equal(kind({}), "tanpa-periode");
  assert.equal(kind({ openPeriods: [period("p")] }), "mulai");
  assert.equal(kind({ openPeriods: [period("p", { drafts: full.slice(1) })] }), "lanjutkan");
  assert.equal(kind({ openPeriods: [period("p", { drafts: full })] }), "kirim");
  assert.equal(kind({ openPeriods: [period("p", { requirements: {} })] }), "mulai", "No files asked is not a finished draft");
  assert.equal(kind({ applications: [application("a", "menunggu")] }), "menunggu");
  assert.equal(kind({ applications: [application("a", "campur")] }), "perbaiki", "One rejection is enough, whatever the other units say");
  assert.equal(kind({ applications: [application("a", "disetujui", false)] }), "selesai");
  assert.equal(kind({ applications: [application("a", "campur", false)] }), "perbaikan-ditutup");
  const upcoming = { id: "u", code: "u", name: "u", startsAt: "2027-02-01T00:00:00.000Z", endsAt: null };
  assert.deepEqual(studentNextStep(overview({ upcomingPeriod: upcoming })), { kind: "tanpa-periode", upcoming });
});

test("With several periods the most urgent step wins", () => {
  const openPeriods = [period("baru")];
  const repair = application("a", "campur");
  assert.equal(kind({ openPeriods, applications: [application("b", "disetujui", false), application("c", "menunggu"), repair] }), "perbaiki");
  assert.equal(kind({ openPeriods, applications: [application("c", "menunggu", false)] }), "menunggu");
  assert.equal(kind({ openPeriods, applications: [application("b", "disetujui", false)] }), "selesai", "An approved student is not asked to apply again");
  assert.equal(kind({ openPeriods, applications: [application("a", "campur", false)] }), "mulai", "A closed rejection can be followed by a new application");
  assert.equal(kind({ openPeriods: [period("lama", { alreadySubmitted: true })] }), "tanpa-periode");

  const chosen = (periods: StudentOpenPeriod[]) => {
    const step = studentNextStep(overview({ openPeriods: periods }));
    return "period" in step ? step.period.id : null;
  };
  const soon = period("dekat", { endsAt: "2027-01-10T00:00:00.000Z" });
  const later = period("jauh", { endsAt: "2027-03-10T00:00:00.000Z" });
  assert.equal(chosen([period("bebas"), later, soon]), "dekat");
  assert.equal(chosen([soon, { ...later, drafts: [draft("keuangan", 0)] }]), "jauh", "The existing draft is continued");
});

test("Draft progress counts only files the period asks for", () => {
  const target = period("p", { drafts: [draft("perpustakaan", 0), draft("keuangan", 5), draft("akademik", 0)] });
  assert.deepEqual(draftProgress(target), { stored: 1, total: 3 });
  assert.deepEqual(draftProgress(target, "perpustakaan"), { stored: 1, total: 2 });
  assert.deepEqual(draftProgress(target, "kaprodi"), { stored: 0, total: 0 });
});

test("Days follow the WIB calendar", () => {
  const now = Date.parse("2027-01-10T16:30:00.000Z"); // 23.30 WIB
  assert.equal(daysLeft(null, now), null);
  assert.equal(daysLeft("2027-01-10T16:59:00.000Z", now), 0);
  assert.equal(daysLeft("2027-01-10T17:30:00.000Z", now), 1, "Past midnight in Jakarta, same day in UTC");
  assert.equal(daysLeft("2027-02-01T03:00:00.000Z", now), 22);
  assert.equal(daysLeft("2027-01-01T00:00:00.000Z", now), 0);
  assert.deepEqual(
    [null, "2027-01-10T16:59:00.000Z", "2027-01-11T10:00:00.000Z", "2027-01-14T10:00:00.000Z", "2027-01-10T16:30:00.000Z"].map((endsAt) => deadlineText(endsAt, now)),
    ["tanpa batas waktu", "ditutup hari ini", "ditutup besok", "ditutup 4 hari lagi", "sudah ditutup"],
  );
  assert.equal(fullDaysBetween("2027-01-09T16:31:00.000Z", now), 0);
  assert.equal(fullDaysBetween("2027-01-07T16:30:00.000Z", now), 3);
});

test("Activities stop at five and end with the first submission", () => {
  const base = application("a", "menunggu");
  const events = VERIFIER_UNITS.map((unit, index) => ({ id: `e${index}`, unit, eventType: "approved" as const, createdAt: `2027-01-0${9 - index}T00:00:00.000Z` }));
  assert.deepEqual(recentActivities(base).map(({ type }) => type), ["submitted"]);
  assert.deepEqual(recentActivities({ ...base, activities: events.slice(0, 2) }).map(({ type }) => type), ["approved", "approved", "submitted"]);
  assert.deepEqual(recentActivities({ ...base, activities: events.slice(0, 5) }).map(({ id }) => id), ["e0", "e1", "e2", "e3", "e4"]);
});
