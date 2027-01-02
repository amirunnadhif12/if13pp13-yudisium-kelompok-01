import assert from "node:assert/strict";
import { asc, eq, like, sql } from "drizzle-orm";
import type { TestContext } from "node:test";
import {
  APPLICATION_OVERALL_STATUSES, deriveApplicationProgress,
  type AdminApplicationDetail, type AdminApplicationPage, type ApplicationUnitStatus, type StopApplicationsResult,
} from "../../src/lib/admin-applications";
import type { StudentApplicationOverview } from "../../src/lib/student-applications";
import type { AuthConfig } from "../../src/server/auth/config";
import type { VerificationResult } from "../../src/server/auth/email-delivery";
import { verifierUnits, type VerifierUnit } from "../../src/server/auth/policy";
import { createAuthMetaRoutes } from "../../src/server/auth/routes";
import type { Database } from "../../src/server/db";
import {
  applicationDocuments as documents, applicationDraftDocuments as drafts, applicationUnitReviews as reviews, applicationVerificationEvents as events,
  authVerifications, users, yudisiumApplications as applications, yudisiumPeriods as periods,
} from "../../src/server/db/schema";
import { assertContract } from "./api-contract";
import { origin, password, signIn, staff, type Client } from "./fixture";

type NewEvent = typeof events.$inferInsert;
type SignedIn = Awaited<ReturnType<typeof signIn>>;
type Target = { applicationId: string; expectedUpdatedAt: string };
type Failure = { error: { code: string; message: string } };

async function eventRules(db: Database) {
  const id = "us14-check";
  try {
    await db.insert(users).values({ id, email: "us14-check@example.test", name: "Uji Riwayat", role: "mahasiswa" });
    await db.insert(periods).values({ id, code: "US14-CHECK", name: "US-14 Check" });
    await db.insert(applications).values({ id, studentId: id, periodId: id });
    const add = (name: string, value: Partial<NewEvent>) => db.insert(events).values({
      id: `${id}-${name}`, applicationId: id, eventType: "approved", actorName: "Petugas", actorRole: "verifikator", ...value,
    });
    const stop = { eventType: "stopped", reason: "Atas permintaan mahasiswa", actorRole: "admin" } as const;
    const refused: Record<string, Partial<NewEvent>> = {
      "no-unit": { decisionStatus: "disetujui" },
      "no-status": { unit: "akademik" },
      "stop-unit": { ...stop, unit: "akademik" },
      "stop-blank": { ...stop, reason: "  " },
      "stop-empty": { ...stop, reason: null },
      "stop-verifier": { ...stop, actorRole: "verifikator" },
      "reactivate-student": { eventType: "reactivated", actorRole: "mahasiswa" },
    };
    for (const [name, value] of Object.entries(refused)) {
      await assert.rejects(add(name, value), (error: { cause?: { code?: string } }) => error.cause?.code === "23514", name);
    }
    await add("approved", { unit: "akademik", decisionStatus: "disetujui" });
    await add("stop-admin", stop);
    await add("stop-student", { ...stop, actorRole: "mahasiswa" });
    await add("reactivate", { eventType: "reactivated", actorRole: "admin" });
  } finally {
    await db.delete(applications).where(eq(applications.id, id));
    await db.delete(periods).where(eq(periods.id, id));
    await db.delete(users).where(eq(users.id, id));
  }
}

const day = 86_400_000;
const pdf = (label: string) => new Uint8Array(Buffer.from(`%PDF-1.7\n${label}\n`, "utf8"));

/** Two open periods and one that has ended, three students who can sign in, and shortcuts to the API. */
async function createFixture(db: Database, config: AuthConfig, client: Client) {
  const routes = createAuthMetaRoutes(db, config);
  const item = (name: string) => ({ name, instructions: "Berkas pengujian" });
  const requirements = { perpustakaan: [item("Surat Bebas Pustaka")], akademik: [item("Transkrip Nilai")] };
  await db.insert(periods).values([
    { id: "us14-a", code: "US14-A", name: "US-14 Periode A", isActive: true, startsAt: new Date(Date.now() - 2 * day), requirements },
    { id: "us14-b", code: "US14-B", name: "US-14 Periode B", isActive: true, startsAt: new Date(Date.now() - day), requirements },
    { id: "us14-ended", code: "US14-ENDED", name: "US-14 Periode Lama", isActive: true, startsAt: new Date(Date.now() - 9 * day), endsAt: new Date(Date.now() - day), requirements },
  ]);

  const students: (SignedIn & { id: string })[] = [];
  for (const index of [0, 1, 2]) {
    const email = `us14-${index}@example.test`;
    const input = { name: `Uji Henti ${index}`, nim: String(3012310950 + index), studyProgramCode: "IF" };
    await client("signUp", 201, { input: { name: input.name, email, password } });
    const account = await signIn(client, email);
    await client("profile", 200, { cookies: account.session, input });
    students.push({ ...account, id: account.data.id });
  }
  const signInStaff = (match: (member: typeof staff[number]) => boolean) => {
    const account = staff.find(match)!;
    return signIn(client, account.email, account.password);
  };
  const [admin, library, academic] = await Promise.all([
    signInStaff(({ role }) => role === "admin"),
    signInStaff(({ verifierUnit }) => verifierUnit === "perpustakaan"),
    signInStaff(({ verifierUnit }) => verifierUnit === "akademik"),
  ]);

  async function call(handler: keyof typeof routes, method: string, path: string, status: number, who?: { session: string[] }, body?: BodyInit | object, headers: Record<string, string> = {}) {
    const json = body && !(body instanceof FormData);
    const response = await routes[handler](new Request(origin + path, {
      method, body: json ? JSON.stringify(body) : body as FormData | undefined,
      headers: { Origin: origin, Cookie: who?.session.join("; ") ?? "", ...(json ? { "Content-Type": "application/json" } : {}), ...headers },
    }));
    assert.equal(response.status, status, await response.clone().text());
    await assertContract(path.split("?")[0], method, response);
    return response.json();
  }

  let inserted = 0;
  const fixture = {
    db, routes, students, admin, library, academic, call,
    stop: (status: number, who: SignedIn | undefined, input: unknown, headers?: Record<string, string>) =>
      call("stopAdminApplications", "POST", "/api/admin/applications/stop", status, who, input as object, headers),
    reactivate: (status: number, who: SignedIn | undefined, input: unknown, headers?: Record<string, string>) =>
      call("reactivateAdminApplication", "POST", "/api/admin/applications/reactivate", status, who, input as object, headers),
    detail: async (applicationId: string): Promise<AdminApplicationDetail> =>
      (await call("adminApplicationDetail", "GET", `/api/admin/applications/detail?applicationId=${applicationId}`, 200, admin)).data,
    async target(applicationId: string): Promise<Target> {
      return { applicationId, expectedUpdatedAt: (await fixture.detail(applicationId)).updatedAt };
    },
    /** Sends a new application through the API, with one file for every requirement. */
    async submit(status: number, who: SignedIn, periodId: string) {
      const form = new FormData();
      form.set("periodId", periodId);
      for (const slot of ["perpustakaan:0", "akademik:0"]) {
        form.set("file:" + slot, new File([pdf(`${periodId} ${slot}`)], "berkas.pdf", { type: "application/pdf" }));
      }
      return call("submitStudentApplication", "POST", "/api/students/me/application", status, who, form);
    },
    /** Puts an application with the given unit decisions straight into the database. */
    async place(studentId: string, periodId: string, decisions: Partial<Record<VerifierUnit, ApplicationUnitStatus>> = {}) {
      const id = `us14-app-${++inserted}`;
      const complete = verifierUnits.every((unit) => decisions[unit] === "disetujui");
      await db.insert(applications).values({ id, studentId, periodId, requirementsSnapshot: requirements, completedAt: complete ? new Date() : null });
      await db.insert(reviews).values(verifierUnits.map((unit) => ({
        id: `${id}-${unit}`, applicationId: id, unit, status: decisions[unit] ?? "menunggu", decidedAt: decisions[unit] ? new Date() : null,
        note: decisions[unit] === "ditolak" ? "Berkas kurang." : null, reviewerName: decisions[unit] ? "Petugas" : null,
      })));
      return id;
    },
    /** Stores a replacement or a draft file for the first library requirement. */
    async upload(status: number, who: SignedIn, periodId: string) {
      const form = new FormData();
      form.set("periodId", periodId);
      form.set("slot", "perpustakaan:0");
      form.set("file", new File([pdf("draf " + periodId)], "draf.pdf", { type: "application/pdf" }));
      return call("saveStudentDraft", "PUT", "/api/students/me/drafts", status, who, form);
    },
    async overview(who: SignedIn): Promise<StudentApplicationOverview> {
      return (await call("studentApplicationOverview", "GET", "/api/students/me/application", 200, who)).data;
    },
    async row(applicationId: string) {
      const [row] = await db.select().from(applications).where(eq(applications.id, applicationId));
      return row;
    },
    history: (applicationId: string) => db.select().from(events).where(eq(events.applicationId, applicationId)).orderBy(asc(events.createdAt), asc(events.id)),
    async clear() {
      await db.delete(applications).where(like(applications.periodId, "us14-%"));
      await db.delete(drafts).where(like(drafts.periodId, "us14-%"));
      // These scenarios send more often than one student may within five minutes.
      await db.delete(authVerifications).where(like(authVerifications.identifier, "rate:student-%"));
    },
    async clean() {
      await fixture.clear();
      await db.delete(periods).where(like(periods.id, "us14-%"));
    },
  };
  return fixture;
}
type Fixture = Awaited<ReturnType<typeof createFixture>>;

async function snapshot({ db }: Fixture, applicationId: string) {
  const [[application], unitReviews, files] = await Promise.all([
    db.select().from(applications).where(eq(applications.id, applicationId)),
    db.select().from(reviews).where(eq(reviews.applicationId, applicationId)).orderBy(asc(reviews.unit)),
    db.select().from(documents).where(eq(documents.applicationId, applicationId)).orderBy(asc(documents.id)),
  ]);
  return { application, unitReviews, files };
}

async function stopAndReactivate(f: Fixture) {
  const { admin, library, students: [owner, peer, third] } = f;
  const sent = (await f.submit(201, owner, "us14-a")).data;
  const id: string = sent.id;
  const target = await f.target(id);
  const reason = "Baris satu\n<b>\"baris dua\"</b>";

  await f.stop(401, undefined, { applications: [target], reason });
  await f.stop(403, owner, { applications: [target], reason });
  await f.stop(403, library, { applications: [target], reason });
  await f.stop(403, admin, { applications: [target], reason }, { Origin: "https://evil.test" });
  await f.reactivate(401, undefined, target);
  await f.reactivate(403, owner, target);
  await f.reactivate(403, library, target);
  await f.reactivate(403, admin, target, { Origin: "https://evil.test" });

  const many = Array.from({ length: 21 }, (_, index) => ({ ...target, applicationId: `us14-many-${index}` }));
  for (const input of [
    { applications: [target], reason: "   " }, { applications: [target], reason: "x".repeat(501) }, { applications: [target] },
    { applications: [target], reason: "nol\0" }, { applications: [], reason }, { applications: [target, target], reason },
    { applications: many, reason }, { applications: [{ applicationId: id }], reason }, { applications: [target], reason, actorId: "lain" },
  ]) await f.stop(422, admin, input);
  await f.reactivate(422, admin, { applicationId: id });
  assert.equal((await f.detail(id)).stoppedAt, null);

  // One request can stop some and skip others, and says why.
  const stale = { ...await f.target(await f.place(peer.id, "us14-a")), expectedUpdatedAt: "2020-01-01T00:00:00.000Z" };
  const missing = { ...target, applicationId: "us14-missing" };
  const before = await snapshot(f, id);
  const first: StopApplicationsResult = (await f.stop(200, admin, { applications: [target, stale, missing], reason: `  ${reason}  ` })).data;
  assert.deepEqual(first, {
    stopped: [id],
    skipped: [{ applicationId: stale.applicationId, reason: "changed" }, { applicationId: "us14-missing", reason: "not_found" }],
  });
  assert.equal((await f.detail(stale.applicationId)).stoppedAt, null);

  // The answer got lost and the Admin presses again: no error, and no second event.
  assert.deepEqual((await f.stop(200, admin, { applications: [target], reason })).data, { stopped: [], skipped: [{ applicationId: id, reason: "already_stopped" }] });
  const [event, ...more] = await f.history(id);
  assert.deepEqual(more, []);
  assert.deepEqual([event.eventType, event.reason, event.unit, event.decisionStatus, event.actorId, event.actorRole], ["stopped", reason, null, null, admin.data.id, "admin"]);

  const after = await snapshot(f, id);
  assert.deepEqual(after.unitReviews, before.unitReviews);
  assert.deepEqual(after.files, before.files);
  assert.ok(after.application.stoppedAt);
  assert.ok(after.application.updatedAt > before.application.updatedAt);
  const stopped = await f.detail(id);
  assert.equal(stopped.overallStatus, "dihentikan");
  assert.equal(stopped.pendingCount, 6);
  assert.deepEqual(stopped.stop, { at: after.application.stoppedAt.toISOString(), reason, actorName: admin.data.name, actorRole: "admin" });
  assert.equal(stopped.otherActive, null);

  // The files stay readable for the same people as before.
  for (const [who, status] of [[owner, 200], [admin, 200], [peer, 403]] as const) {
    const response = await f.routes.applicationDocument(new Request(`${origin}/api/documents/${sent.documents[0].id}`, { headers: { Cookie: who.session.join("; ") } }));
    assert.equal(response.status, status);
  }

  assert.equal((await f.reactivate(409, admin, target) as Failure).error.code, "APPLICATION_CHANGED");
  await f.reactivate(404, admin, missing);
  const other = await f.place(owner.id, "us14-b");
  const blocked: Failure = await f.reactivate(409, admin, await f.target(id));
  assert.deepEqual([blocked.error.code, blocked.error.message], ["ACTIVE_APPLICATION_EXISTS", "Mahasiswa sudah punya pengajuan aktif di US-14 Periode B."]);
  assert.deepEqual((await f.detail(id)).otherActive, { id: other, periodName: "US-14 Periode B" });
  await f.db.delete(applications).where(eq(applications.id, other));

  const active: AdminApplicationDetail = (await f.reactivate(200, admin, await f.target(id))).data;
  assert.equal(active.stoppedAt, null);
  assert.equal(active.stop, null);
  assert.equal(active.overallStatus, "menunggu");
  assert.deepEqual((await snapshot(f, id)).unitReviews, before.unitReviews);
  assert.deepEqual((await f.history(id)).map(({ eventType, actorRole, reason }) => [eventType, actorRole, reason]), [["stopped", "admin", reason], ["reactivated", "admin", null]]);
  // Pressing it again on an active application changes nothing.
  await f.reactivate(200, admin, await f.target(id));
  assert.equal((await f.history(id)).length, 2);

  // A finished application keeps its completion date and its six approvals.
  const finished = await f.place(third.id, "us14-a", Object.fromEntries(verifierUnits.map((unit) => [unit, "disetujui"])));
  const complete = await snapshot(f, finished);
  // Two Admins at once.
  const finishedTarget = await f.target(finished);
  const race: StopApplicationsResult[] = (await Promise.all([1, 2].map(() => f.stop(200, admin, { applications: [finishedTarget], reason })))).map(({ data }) => data);
  assert.deepEqual(race.flatMap(({ stopped }) => stopped), [finished]);
  assert.deepEqual(race.flatMap(({ skipped }) => skipped), [{ applicationId: finished, reason: "already_stopped" }]);
  assert.equal((await f.history(finished)).length, 1);
  const halted = await f.detail(finished);
  assert.equal(halted.completedAt, complete.application.completedAt!.toISOString());
  assert.deepEqual([halted.overallStatus, halted.approvedCount], ["dihentikan", 6]);
  assert.equal((await f.reactivate(200, admin, await f.target(finished))).data.overallStatus, "lengkap");
}

async function verifierLock(f: Fixture) {
  const { admin, library, academic, students: [owner] } = f;
  const reason = "Atas permintaan mahasiswa";
  const queue = async () => (await f.call("verifierApplications", "GET", "/api/verifiers/applications?periodId=us14-a", 200, library)).data;
  const listed = async () => (await f.call("verifierYudisiumRequirements", "GET", "/api/verifiers/yudisium-requirements", 200, library)).data.rows as { id: string }[];
  const decide = (status: number, who: SignedIn, applicationId: string, decision: string) =>
    f.call("verifierApplicationDecision", "POST", "/api/verifiers/applications/decision", status, who, { applicationId, decision });
  const mark = (status: number, who: SignedIn, applicationId: string, value: string, why?: string) =>
    f.call("verifierRequirementReview", "PUT", "/api/verifiers/applications/requirements/review", status, who, { applicationId, requirementIndex: 0, status: value, reason: why });

  const id: string = (await f.submit(201, owner, "us14-a")).data.id;
  await mark(200, library, id, "ditolak", "Hasil pindai buram.");
  await decide(200, library, id, "ditolak");
  const totalBefore: number = (await queue()).summary.total;
  assert.ok((await listed()).some((row) => row.id === id));
  await f.stop(200, admin, { applications: [await f.target(id)], reason });

  const after = await queue();
  assert.equal(after.summary.total, totalBefore - 1);
  assert.equal(after.summary.ditolak, 0);
  assert.ok(!after.items.some(({ applicationId }: { applicationId: string }) => applicationId === id));
  assert.ok(!(await listed()).some((row) => row.id === id));

  // An old link still opens, read-only, and says what happened.
  const detail = (await f.call("verifierApplicationDetail", "GET", `/api/verifiers/applications/detail?applicationId=${id}`, 200, library)).data;
  assert.deepEqual(detail.capabilities, { canApprove: false, canReject: false, lockReason: "stopped", approveBlockReason: null, rejectBlockReason: null });
  assert.deepEqual([detail.decisionHistory[0].eventType, detail.decisionHistory[0].reason], ["stopped", reason]);

  for (const refused of [
    await decide(409, library, id, "disetujui"),
    await mark(409, library, id, "disetujui"),
    await f.call("submitStudentRevision", "POST", "/api/students/me/revisions", 409, owner, { applicationId: id, unit: "perpustakaan" }),
  ] as Failure[]) assert.equal(refused.error.code, "APPLICATION_STOPPED");

  // A finished application that was stopped says "stopped", not "completed".
  await f.db.update(applications).set({ completedAt: new Date() }).where(eq(applications.id, id));
  assert.equal((await f.call("verifierApplicationDetail", "GET", `/api/verifiers/applications/detail?applicationId=${id}`, 200, library)).data.capabilities.lockReason, "stopped");
  assert.equal((await decide(409, library, id, "disetujui") as Failure).error.code, "APPLICATION_STOPPED");
  await f.clear();

  // A decision and a stop at the same moment: whichever comes second sees the first.
  for (let round = 0; round < 6; round++) {
    const both: string = (await f.submit(201, owner, "us14-a")).data.id;
    await mark(200, academic, both, "disetujui");
    const target = await f.target(both);
    const send = (handler: "verifierApplicationDecision" | "stopAdminApplications", who: SignedIn, body: unknown) =>
      f.routes[handler](new Request(origin + "/api", { method: "POST", body: JSON.stringify(body), headers: { Origin: origin, "Content-Type": "application/json", Cookie: who.session.join("; ") } }));
    const requests = [
      () => send("verifierApplicationDecision", academic, { applicationId: both, decision: "disetujui" }),
      () => send("stopAdminApplications", admin, { applications: [target], reason }),
    ];
    if (round % 2) requests.reverse();
    const answers = await Promise.all(requests.map((request) => request()));
    if (round % 2) answers.reverse();
    const [decision, stop] = await Promise.all(answers.map((answer) => answer.json()));
    const kinds = (await f.history(both)).map(({ eventType }) => eventType);
    if (answers[0].status === 200) {
      assert.deepEqual(stop.data, { stopped: [], skipped: [{ applicationId: both, reason: "changed" }] });
      assert.deepEqual(kinds, ["approved"]);
    } else {
      assert.equal(decision.error.code, "APPLICATION_STOPPED");
      assert.deepEqual(stop.data, { stopped: [both], skipped: [] });
      assert.deepEqual(kinds, ["stopped"]);
    }
    await f.clear();
  }
}

async function oneActiveApplication(f: Fixture) {
  const { admin, students: [owner] } = f;
  const reason = "Atas permintaan mahasiswa";
  const approved = Object.fromEntries(verifierUnits.map((unit) => [unit, "disetujui" as const]));

  // Another active application blocks a new one, unless it cannot continue anymore.
  const blocking = [["us14-ended", {}], ["us14-ended", approved], ["us14-a", { akademik: "ditolak" }]] as const;
  for (const [periodId, decisions] of blocking) {
    const id = await f.place(owner.id, periodId, decisions);
    const sent: Failure = await f.submit(409, owner, "us14-b");
    assert.equal(sent.error.code, "ACTIVE_APPLICATION_EXISTS");
    assert.match(sent.error.message, /^Anda masih punya pengajuan aktif di US-14 Periode (Lama|A)\.$/);
    assert.equal((await f.upload(409, owner, "us14-b") as Failure).error.code, "ACTIVE_APPLICATION_EXISTS");
    assert.equal((await f.row(id)).stoppedAt, null);
    await f.clear();
  }

  // Rejected in a period that has ended: the new application replaces it.
  const stuck = await f.place(owner.id, "us14-ended", { akademik: "ditolak", keuangan: "disetujui" });
  const before = await snapshot(f, stuck);
  const empty = new FormData();
  empty.set("periodId", "us14-b");
  await f.call("submitStudentApplication", "POST", "/api/students/me/application", 422, owner, empty);
  assert.equal((await f.row(stuck)).stoppedAt, null, "A new application that fails does not stop the old one");
  assert.deepEqual(await f.history(stuck), []);
  await f.upload(200, owner, "us14-b");
  assert.equal((await f.row(stuck)).stoppedAt, null, "Uploading a file does not stop it either");

  const fresh: string = (await f.submit(201, owner, "us14-b")).data.id;
  const after = await snapshot(f, stuck);
  assert.ok(after.application.stoppedAt);
  assert.deepEqual(after.unitReviews, before.unitReviews);
  const [autoStop, ...more] = await f.history(stuck);
  assert.deepEqual(more, []);
  assert.deepEqual([autoStop.eventType, autoStop.actorRole, autoStop.actorId, autoStop.reason], ["stopped", "mahasiswa", owner.id, "Dilanjutkan di US-14 Periode B"]);
  assert.deepEqual((await f.detail(stuck)).stop?.actorRole, "mahasiswa");
  assert.equal((await f.submit(409, owner, "us14-b") as Failure).error.code, "YUDISIUM_APPLICATION_EXISTS");

  // The student sees why, and the stopped application is no longer something to repair.
  const overview = await f.overview(owner);
  const [current, old] = ["us14-b", "us14-ended"].map((periodId) => overview.applications.find((item) => item.periodId === periodId)!);
  assert.deepEqual([current.id, current.stoppedAt, current.stopReason], [fresh, null, null]);
  assert.deepEqual([old.stoppedAt, old.stopReason, old.canRevise, old.progress.overallStatus], [after.application.stoppedAt.toISOString(), "Dilanjutkan di US-14 Periode B", false, "dihentikan"]);
  await f.clear();

  // Once the Admin has stopped it, the student can apply in another period.
  const waiting = await f.place(owner.id, "us14-a");
  await f.stop(200, admin, { applications: [await f.target(waiting)], reason });
  assert.equal((await f.overview(owner)).applications[0].canRevise, false, "The period is still open, but a stopped application cannot be repaired");
  assert.equal((await f.upload(409, owner, "us14-a") as Failure).error.code, "APPLICATION_STOPPED");
  const draft = (await f.upload(200, owner, "us14-b")).data;
  // The Admin activates the old one while the student is still uploading: the draft stays, the next upload explains.
  await f.reactivate(200, admin, await f.target(waiting));
  assert.equal((await f.upload(409, owner, "us14-b") as Failure).error.code, "ACTIVE_APPLICATION_EXISTS");
  assert.deepEqual((await f.overview(owner)).openPeriods.find(({ id }) => id === "us14-b")!.drafts.map(({ id }) => id), [draft.id]);
  await f.stop(200, admin, { applications: [await f.target(waiting)], reason });
  await f.submit(201, owner, "us14-b");
  await f.clear();

  // The old period opens again just before sending, so the rejected application can be repaired after all.
  const reopened = await f.place(owner.id, "us14-ended", { akademik: "ditolak" });
  const endsAt = (value: Date) => f.db.update(periods).set({ endsAt: value }).where(eq(periods.id, "us14-ended"));
  await endsAt(new Date(Date.now() + day));
  await f.submit(409, owner, "us14-b");
  await endsAt(new Date(Date.now() - day));
  assert.equal((await f.row(reopened)).stoppedAt, null);
  await f.clear();

  // Two new applications at once, in two periods: one of them wins.
  for (let round = 0; round < 3; round++) {
    const send = (periodId: string) => {
      const form = new FormData();
      form.set("periodId", periodId);
      for (const slot of ["perpustakaan:0", "akademik:0"]) form.set("file:" + slot, new File([pdf(slot)], "berkas.pdf", { type: "application/pdf" }));
      return f.routes.submitStudentApplication(new Request(origin + "/api/students/me/application", { method: "POST", body: form, headers: { Origin: origin, Cookie: owner.session.join("; ") } }));
    };
    const statuses = (await Promise.all([send("us14-a"), send("us14-b")])).map(({ status }) => status);
    assert.deepEqual(statuses.sort(), [201, 409]);
    await f.clear();
  }
}

async function adminCounts(f: Fixture) {
  const { admin } = f;
  const rejected = { akademik: "ditolak", keuangan: "disetujui" } as const;
  const approved = Object.fromEntries(verifierUnits.map((unit) => [unit, "disetujui" as const]));
  const ids = ["tunggu", "tolak", "macet", "lengkap", "henti-tolak", "henti-lengkap", "henti-lama"];
  const people = ids.map((name) => `us14-hitung-${name}`);
  try {
    await f.db.insert(users).values(people.map((id) => ({ id, email: `${id}@example.test`, name: id, role: "mahasiswa" as const })));
    const [waiting, open, stuck, complete, stoppedOpen, stoppedComplete, stoppedOld] = [
      await f.place(people[0], "us14-a"), await f.place(people[1], "us14-a", rejected), await f.place(people[2], "us14-ended", rejected),
      await f.place(people[3], "us14-a", approved), await f.place(people[4], "us14-a", rejected), await f.place(people[5], "us14-a", approved),
      await f.place(people[6], "us14-ended", rejected),
    ];
    const list = async (query: string) => (await f.call("adminApplications", "GET", `/api/admin/applications?q=us14-hitung&${query}`, 200, admin)).data as AdminApplicationPage;
    const names = async (query: string) => (await list(query)).applications.map(({ id }) => id).sort();
    const dashboard = async (periodId: string) => (await f.call("adminDashboard", "GET", `/api/admin/dashboard?periodId=${periodId}`, 200, admin)).data;
    assert.equal((await dashboard("us14-a")).stuckApplications, 2);

    const reason = "Perbaikan tidak dikirim sampai periode berakhir";
    await f.stop(200, admin, { reason, applications: await Promise.all([stoppedOpen, stoppedComplete, stoppedOld].map((id) => f.target(id))) });

    // The list, its filter and the shared rule in src/lib agree on every row.
    const { applications: all, total } = await list("sort=overallStatus&direction=asc");
    assert.equal(total, 7);
    assert.deepEqual(all.map(({ overallStatus }) => overallStatus), ["menunggu", "ditolak", "ditolak", "lengkap", "dihentikan", "dihentikan", "dihentikan"]);
    for (const row of all) {
      const units = verifierUnits.map((unit) => ({ unit, status: row.unitStatuses[unit] }));
      assert.equal(row.overallStatus, deriveApplicationProgress(units, row.stoppedAt).overallStatus);
    }
    for (const status of APPLICATION_OVERALL_STATUSES) {
      assert.deepEqual(await names(`status=${status}`), all.filter((row) => row.overallStatus === status).map(({ id }) => id).sort());
    }
    assert.deepEqual(await names("status=macet"), [stuck]);
    assert.deepEqual(await names("status=dihentikan"), [stoppedOpen, stoppedComplete, stoppedOld].sort());

    const { statistics, stuckApplications, unitQueues, recentActivities } = await dashboard("us14-a");
    assert.deepEqual(statistics, { total: 3, menunggu: 1, ditolak: 1, lengkap: 1, dihentikan: 2 });
    for (const status of APPLICATION_OVERALL_STATUSES) assert.equal((await list(`periodId=us14-a&status=${status}`)).total, statistics[status]);
    assert.equal(stuckApplications, 1, "Counted over every period, not only the chosen one");
    assert.equal(unitQueues.find(({ unit }: { unit: string }) => unit === "akademik").menunggu, 1);
    assert.deepEqual(recentActivities.map(({ applicationId, eventType }: { applicationId: string; eventType: string }) => [applicationId, eventType]).sort(),
      [[stoppedOpen, "stopped"], [stoppedComplete, "stopped"]].sort());

    // Activated again without any decision, it still waits for the units.
    await f.stop(200, admin, { reason, applications: [await f.target(waiting)] });
    assert.deepEqual((await dashboard("us14-a")).unattendedApplications, []);
    await f.reactivate(200, admin, await f.target(waiting));
    assert.deepEqual((await dashboard("us14-a")).unattendedApplications.map(({ applicationId }: { applicationId: string }) => applicationId), [waiting]);

    // When the period opens again, a rejected application can be repaired and is not stuck anymore.
    await f.db.update(periods).set({ endsAt: null }).where(eq(periods.id, "us14-ended"));
    assert.deepEqual(await names("status=macet"), []);
    assert.deepEqual(await names("status=ditolak"), [open, stuck].sort());
    assert.deepEqual(await names("status=lengkap"), [complete]);
  } finally {
    await f.db.update(periods).set({ endsAt: new Date(Date.now() - day) }).where(eq(periods.id, "us14-ended"));
    await f.clear();
    await f.db.delete(users).where(like(users.id, "us14-hitung-%"));
  }
}

async function studentEmails(f: Fixture, config: AuthConfig) {
  const { admin } = f;
  const people = ["pertama", "kedua", "nonaktif", "demo"].map((name) => ({
    id: `us14-surat-${name}`, name, role: "mahasiswa" as const, frozen: name === "nonaktif",
    email: name === "demo" ? "us14-surat@example.test" : `us14-${name}@kampus-uji.id`,
  }));
  const sent: { email: string; result: VerificationResult }[] = [];
  const tasks: (() => Promise<void>)[] = [];
  let failing = "";
  const routes = createAuthMetaRoutes(f.db, config, {
    sender: async (email, result) => {
      sent.push({ email, result });
      if (email === failing) throw new Error("Test SMTP unavailable");
    },
    schedule: (task) => { tasks.push(task); },
  });
  const post = async (handler: "stopAdminApplications" | "reactivateAdminApplication", body: unknown, status = 200) => {
    const response = await routes[handler](new Request(origin + "/api", {
      method: "POST", body: JSON.stringify(body), headers: { Origin: origin, "Content-Type": "application/json", Cookie: admin.session.join("; ") },
    }));
    assert.equal(response.status, status);
    // Nothing is sent before the answer is ready.
    assert.deepEqual(sent, []);
    for (const task of tasks.splice(0)) await task();
    return { data: (await response.json()).data, mail: sent.splice(0) };
  };
  try {
    await f.db.insert(users).values(people);
    const ids: string[] = [];
    for (const { id } of people) ids.push(await f.place(id, "us14-a"));
    const reason = "Salah memilih periode";
    const targets = await Promise.all(ids.map((id) => f.target(id)));
    const [first, second] = people.map(({ email }) => email);

    // A failing mail server does not undo the stop or hold back the next email. Frozen and demo accounts get none.
    failing = first;
    const stop = await post("stopAdminApplications", { applications: [...targets, { ...targets[0], applicationId: "us14-missing" }], reason });
    assert.deepEqual(stop.data, { stopped: ids, skipped: [{ applicationId: "us14-missing", reason: "not_found" }] });
    const url = new URL("/dashboard/mahasiswa", origin);
    const periodName = "US-14 Periode A";
    assert.deepEqual(stop.mail, [first, second].map((email) => ({ email, result: { kind: "stopped", reason, periodName, url } })));
    assert.deepEqual((await post("stopAdminApplications", { applications: targets, reason })).mail, [], "Already stopped, so already told");

    failing = "";
    const target = await f.target(ids[1]);
    assert.deepEqual((await post("reactivateAdminApplication", target)).mail, [{ email: second, result: { kind: "reactivated", periodName, url } }]);
    assert.deepEqual((await post("reactivateAdminApplication", target)).mail, []);

    // The database fails at the second of two. The first was saved, and trying again will call it already stopped, so its student must hear now.
    await f.db.update(applications).set({ stoppedAt: null }).where(eq(applications.id, ids[0]));
    await f.db.execute(sql`create function us14_fail() returns trigger language plpgsql as $$ begin raise exception 'us14 test failure'; end $$`);
    await f.db.execute(sql.raw(`create trigger us14_fail before update on yudisium_applications for each row when (new.id = '${ids[1]}') execute function us14_fail()`));
    const both = { applications: await Promise.all(ids.slice(0, 2).map((id) => f.target(id))), reason };
    assert.deepEqual((await post("stopAdminApplications", both, 503)).mail.map(({ email }) => email), [first]);
    await f.db.execute(sql`drop function us14_fail cascade`);
    const again = await post("stopAdminApplications", both);
    assert.deepEqual([again.data.stopped, again.mail.map(({ email }) => email)], [[ids[1]], [second]]);
  } finally {
    await f.db.execute(sql`drop function if exists us14_fail cascade`);
    await f.clear();
    await f.db.delete(users).where(like(users.id, "us14-surat-%"));
  }
}

export async function stopApplicationCases(t: TestContext, db: Database, config: AuthConfig, client: Client) {
  await t.test("The database refuses malformed history", () => eventRules(db));
  const fixture = await createFixture(db, config, client);
  const scenario = (name: string, run: (f: Fixture) => Promise<void>) =>
    t.test(name, () => run(fixture).finally(() => fixture.clear()));
  try {
    await scenario("Admin stops applications and can activate them again", stopAndReactivate);
    await scenario("Verifiers and the student cannot change a stopped application", verifierLock);
    await scenario("A student has one active application, and a stuck one makes room by itself", oneActiveApplication);
    await scenario("Admin filters, counts and the shared rule agree", adminCounts);
    await scenario("The student hears about it by email", (f) => studentEmails(f, config));
  } finally {
    await fixture.clean();
  }
}
