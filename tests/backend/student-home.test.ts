import assert from "node:assert/strict";
import { test } from "node:test";
import { deriveApplicationProgress, normalizeUnitReviews, type ApplicationUnitStatus } from "../../src/lib/admin-applications";
import { VERIFIER_UNITS, type VerifierUnit } from "../../src/lib/auth-types";
import { blocksNewApplication, type StudentApplicationOverview, type StudentDraftDocument, type StudentOpenPeriod, type StudentSubmittedApplication } from "../../src/lib/student-applications";
import {
  STUDENT_ACTIVITY_LIMIT, daysLeft, deadlineText, draftProgress, fileChecklist, relativeDay, studentStages, fullDaysBetween, recentActivities, studentNextStep, studentRejections, timeLeft, timeLeftLabel, urgentDeadline,
} from "../../src/lib/student-home";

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
    completedAt: status === "disetujui" ? "2027-01-05T00:00:00.000Z" : null, stoppedAt: null, stopReason: null, requirementsSnapshot: {},
    progress: deriveApplicationProgress(units), units, documents: [], rejectedRequirements: [], activities: [],
  };
}
/** Stopped by the Admin. The unit decisions stay as they were. */
function stopped(id: string, status: Parameters<typeof application>[1] = "campur"): StudentSubmittedApplication {
  const before = application(id, status, false);
  const stoppedAt = "2027-01-06T00:00:00.000Z";
  return { ...before, stoppedAt, stopReason: "Salah memilih periode", progress: deriveApplicationProgress(before.units, stoppedAt) };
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

test("A stopped or stuck application makes room for a new one, and the step says so", () => {
  const openPeriods = [period("baru")];
  const previous = (change: Partial<StudentApplicationOverview>) => {
    const step = studentNextStep(overview(change));
    return "previous" in step ? step.previous?.id ?? null : undefined;
  };
  for (const status of ["menunggu", "campur", "disetujui"] as const) assert.equal(kind({ applications: [stopped("a", status)] }), "dihentikan");
  assert.equal(kind({ openPeriods, applications: [stopped("a")] }), "mulai");
  assert.equal(kind({ openPeriods, applications: [stopped("a"), application("b", "menunggu")] }), "menunggu");
  assert.equal(kind({ openPeriods: [period("lama", { alreadySubmitted: true })], applications: [stopped("lama")] }), "dihentikan");

  assert.equal(previous({ openPeriods }), null);
  assert.equal(previous({ openPeriods, applications: [stopped("a")] }), "a");
  assert.equal(previous({ openPeriods, applications: [application("a", "campur", false)] }), "a");
  assert.equal(previous({ openPeriods, applications: [stopped("baru-henti"), application("macet", "campur", false)] }), "macet", "What sending will change comes first");

  const upcoming = { id: "u", code: "u", name: "u", startsAt: "2027-02-01T00:00:00.000Z", endsAt: null };
  const step = studentNextStep(overview({ upcomingPeriod: upcoming, applications: [stopped("a")] }));
  assert.deepEqual(step, { kind: "dihentikan", application: stopped("a"), upcoming });
  assert.equal(studentStages(step), null);
  assert.equal(urgentDeadline(step, Date.now()), null);
});

test("Only an application that can still go on blocks a new one", () => {
  assert.equal(blocksNewApplication(application("a", "menunggu", false)), true);
  assert.equal(blocksNewApplication(application("a", "disetujui", false)), true);
  assert.equal(blocksNewApplication(application("a", "campur", true)), true);
  assert.equal(blocksNewApplication(application("a", "campur", false)), false);
  for (const status of ["menunggu", "disetujui", "campur"] as const) assert.equal(blocksNewApplication(stopped("a", status)), false);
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
    ["Tanpa batas waktu", "Ditutup hari ini", "Ditutup besok", "Ditutup 4 hari lagi", "Sudah ditutup"],
  );
  assert.equal(fullDaysBetween("2027-01-09T16:31:00.000Z", now), 0);
  assert.equal(fullDaysBetween("2027-01-07T16:30:00.000Z", now), 3);
});

test("Activities are newest first, end with the first submission, and stop at the limit", () => {
  const base = application("a", "menunggu");
  const events = VERIFIER_UNITS.map((unit, index) => ({ id: `e${index}`, unit, eventType: "approved" as const, createdAt: `2027-01-0${9 - index}T00:00:00.000Z` }));
  assert.deepEqual(recentActivities(base).map(({ type }) => type), ["submitted"]);
  assert.deepEqual(recentActivities({ ...base, activities: events.slice(0, 2) }).map(({ type }) => type), ["approved", "approved", "submitted"]);
  assert.equal(recentActivities({ ...base, activities: events }).length, 7, "All of a normal history is kept");
  const long = Array.from({ length: STUDENT_ACTIVITY_LIMIT }, (_, index) => ({ ...events[0], id: `l${index}` }));
  assert.deepEqual(recentActivities({ ...base, activities: long }).map(({ id }) => id), long.map(({ id }) => id));
});

test("The deadline warning needs both a close deadline and something to send", () => {
  const now = Date.parse("2027-01-10T03:00:00.000Z");
  const urgent = (change: Partial<StudentApplicationOverview>) => urgentDeadline(studentNextStep(overview(change)), now);
  const at = (endsAt: string | null) => urgent({ openPeriods: [period("p", { endsAt })] });
  const soon = "2027-01-13T16:59:00.000Z"; // The third day, 23.59 WIB
  assert.equal(at(soon), soon);
  assert.equal(at("2027-01-13T17:00:00.000Z"), null, "The fourth day in WIB");
  assert.equal(at(null), null);
  assert.equal(at("2027-01-10T03:00:00.000Z"), null, "Already closed");
  const sent = (status: ApplicationUnitStatus | "campur", canRevise = true) =>
    urgent({ applications: [{ ...application("a", status, canRevise), periodEndsAt: soon }] });
  assert.equal(sent("campur"), soon);
  assert.equal(sent("campur", false), null);
  assert.equal(sent("menunggu"), null, "Waiting is not the student's turn");
  assert.equal(sent("disetujui", false), null);
});

test("Time left never goes below zero", () => {
  const end = "2027-01-13T00:00:00.000Z";
  const left = (now: string) => Object.values(timeLeft(end, Date.parse(now)));
  assert.deepEqual(left("2027-01-10T21:29:30.000Z"), [2, 2, 30, 30]);
  assert.deepEqual(left("2027-01-12T00:00:00.000Z"), [1, 0, 0, 0]);
  assert.deepEqual(left("2027-01-12T00:00:01.000Z"), [0, 23, 59, 59]);
  assert.deepEqual(left("2027-01-14T00:00:00.000Z"), [0, 0, 0, 0]);
  assert.equal(timeLeftLabel({ days: 2, hours: 9 }), "Sisa 2 hari 9 jam");
  assert.equal(timeLeftLabel({ days: 1, hours: 0 }), "Sisa 1 hari");
});

test("Rejection reasons list what still needs a new file first", () => {
  const base = application("a", "campur"); // perpustakaan and one other unit are rejected
  const [first, second] = base.units.filter(({ status }) => status === "ditolak").map(({ unit }) => unit);
  const reject = (requirementIndex: number, ready: boolean) => ({
    unit: first, requirementIndex, reason: `alasan ${requirementIndex}`, reviewedAt: null, draft: ready ? draft(first, requirementIndex) : null,
  });
  const list = studentRejections({
    units: base.units.map((review) => (review.unit === second ? { ...review, note: "Datang ke loket" } : review)),
    requirementsSnapshot: { [first]: [item("A"), item("B")] },
    rejectedRequirements: [reject(0, true), reject(1, false)],
  });
  assert.deepEqual(list.map(({ unit, requirementName, reason, ready }) => [unit, requirementName, reason, ready]), [
    [first, "B", "alasan 1", false], [second, null, "Datang ke loket", false], [first, "A", "alasan 0", true],
  ]);
});

test("The stages follow the next step", () => {
  const stages = (change: Partial<StudentApplicationOverview>) => studentStages(studentNextStep(overview(change)))?.map((state) => state[0]).join("");
  const full = [draft("perpustakaan", 0), draft("perpustakaan", 1), draft("keuangan", 0)];
  assert.equal(stages({}), undefined);
  assert.equal(stages({ openPeriods: [period("p")] }), "cuuu");
  assert.equal(stages({ openPeriods: [period("p", { requirements: {} })] }), "dcuu", "Nothing to upload");
  assert.equal(stages({ openPeriods: [period("p", { drafts: full })] }), "dcuu");
  assert.equal(stages({ applications: [application("a", "menunggu")] }), "ddcu");
  assert.equal(stages({ applications: [application("a", "campur")] }), "ddru");
  assert.equal(stages({ applications: [application("a", "campur", false)] }), "ddru");
  assert.equal(stages({ applications: [application("a", "disetujui", false)] }), "dddd");
});

test("The file list starts with what is missing", () => {
  const list = fileChecklist(period("p", { drafts: [draft("perpustakaan", 0)] }));
  assert.deepEqual(list.map(({ name, stored }) => [name, stored]), [["B", false], ["C", false], ["A", true]]);
});

test("Relative days follow the WIB calendar", () => {
  const now = Date.parse("2027-01-10T17:30:00.000Z"); // 11 January, 00.30 WIB
  assert.equal(relativeDay("2027-01-10T17:05:00.000Z", now), "Hari ini");
  assert.equal(relativeDay("2027-01-10T16:55:00.000Z", now), "Kemarin");
  assert.equal(relativeDay("2027-01-05T03:00:00.000Z", now), "6 hari lalu");
});
