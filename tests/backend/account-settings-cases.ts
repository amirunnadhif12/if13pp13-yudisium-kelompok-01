import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { normalizePhone } from "../../src/lib/account-settings";
import type { AuthConfig } from "../../src/server/auth/config";
import { createAuthMetaRoutes, type AuthMetaRoutes } from "../../src/server/auth/routes";
import type { Database } from "../../src/server/db";
import { authVerifications, userProfiles, users, yudisiumApplications, yudisiumPeriods } from "../../src/server/db/schema";
import { avatarKey } from "../../src/server/storage";
import { memory } from "./memory-store";
import { assertContract } from "./api-contract";
import { origin, signIn, staff, userByEmail, type Client } from "./fixture";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

const locations = {
  accountSettings: ["/api/account", "GET"], updateAccountContact: ["/api/account", "PATCH"],
  accountAvatar: ["/api/account/avatar", "GET"], uploadAccountAvatar: ["/api/account/avatar", "PUT"],
  deleteAccountAvatar: ["/api/account/avatar", "DELETE"], changeAccountPassword: ["/api/account/password", "POST"],
} as const satisfies Partial<Record<keyof AuthMetaRoutes, readonly [string, string]>>;

export async function accountSettingsCases(db: Database, config: AuthConfig, client: Client) {
  const routes = createAuthMetaRoutes(db, config);
  async function call(name: keyof typeof locations, status: number, opts: {
    cookies?: string[]; input?: unknown; bytes?: Buffer; type?: string; from?: string;
  } = {}) {
    const [path, method] = locations[name];
    const headers = new Headers({ Cookie: opts.cookies?.join("; ") ?? "" });
    if (method !== "GET") {
      headers.set("Origin", opts.from ?? origin);
      headers.set("Content-Type", opts.type ?? "application/json");
    }
    const body = method === "GET" ? undefined : opts.bytes ? new Uint8Array(opts.bytes) : JSON.stringify(opts.input ?? {});
    const response = await routes[name](new Request(origin + path, { method, headers, body }));
    assert.equal(response.status, status, `${name}: ${await response.clone().text()}`);
    if (name !== "accountAvatar" || status !== 200) await assertContract(path, method, response);
    return response;
  }
  const settings = async (response: Response) => (await response.json()).data;

  assert.equal(normalizePhone("0812-3456-7890"), "+6281234567890");
  assert.equal(normalizePhone("62 812 3456 7890"), "+6281234567890");
  assert.equal(normalizePhone("+65 9123 4567"), "+6591234567");
  for (const invalid of ["", "12345", "0812abc", "+62812", "++6281234567890"]) assert.equal(normalizePhone(invalid), null, invalid);

  const first = "Settings-first-9471";
  const second = "Settings-second-9471";
  const email = "settings@example.test";
  for (const address of [email, "settings-other@example.test"]) {
    await client("signUp", 201, { input: { name: "Pengguna Pengaturan", email: address, password: first } });
  }
  const { session: cookies } = await signIn(client, email, first);
  const { session: elsewhere } = await signIn(client, email, first);
  const { session: other } = await signIn(client, "settings-other@example.test", first);
  const { id } = await userByEmail(db, email);

  for (const name of Object.keys(locations) as (keyof typeof locations)[]) {
    await call(name, 401, name === "uploadAccountAvatar" ? { bytes: PNG, type: "image/png" }
      : { input: name === "updateAccountContact" ? { phone: null }
        : name === "changeAccountPassword" ? { currentPassword: first, password: second } : {} });
  }

  assert.deepEqual(await settings(await call("accountSettings", 200, { cookies })), {
    phone: null, avatarUpdatedAt: null, nim: null, studyProgramCode: null,
  });
  assert.equal((await settings(await call("updateAccountContact", 200, { cookies, input: { phone: "0812 3456 7890" } }))).phone, "+6281234567890");
  await call("updateAccountContact", 422, { cookies, input: { phone: "123" } });
  await call("updateAccountContact", 422, { cookies, input: { phone: null, email: "new@example.test" } });
  await call("updateAccountContact", 403, { cookies, input: { phone: null }, from: "https://evil.example" });

  await call("accountAvatar", 404, { cookies });
  const upload = { cookies, bytes: PNG, type: "image/png" };
  await call("uploadAccountAvatar", 403, { ...upload, from: "https://evil.example" });
  await call("uploadAccountAvatar", 415, { ...upload, type: "image/svg+xml" });
  await call("uploadAccountAvatar", 415, { ...upload, type: "image/jpeg" });
  await call("uploadAccountAvatar", 413, { ...upload, bytes: Buffer.concat([PNG, Buffer.alloc(512 * 1024)]) });
  const saved = await settings(await call("uploadAccountAvatar", 200, upload));
  assert.ok(saved.avatarUpdatedAt);
  assert.equal(saved.phone, "+6281234567890", "Saving a photo keeps the phone number");
  const image = await call("accountAvatar", 200, { cookies });
  assert.equal(image.headers.get("content-type"), "image/png");
  assert.equal(image.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), PNG);
  await call("accountAvatar", 404, { cookies: other });
  assert.equal((await settings(await call("accountSettings", 200, { cookies: other }))).phone, null);
  const photos = () => [...memory.files.keys()].filter((key) => key.startsWith(`foto-profil/${id}/`));
  assert.deepEqual(photos(), [avatarKey(id, new Date(saved.avatarUpdatedAt))]);
  const photoOf = async (viewer: string[] | undefined, status: number, userId = id) => {
    const response = await routes.userAvatar(new Request(`${origin}/api/users/${encodeURIComponent(userId)}/avatar?v=1`, { headers: { Cookie: viewer?.join("; ") ?? "" } }));
    assert.equal(response.status, status);
    if (status === 200) assert.deepEqual(Buffer.from(await response.arrayBuffer()), PNG);
    else await assertContract("/api/users/{userId}/avatar", "GET", response);
  };
  const staffSession = async (unit: string | null) => {
    const member = staff.find(({ verifierUnit }) => verifierUnit === unit)!;
    return (await signIn(client, member.email, member.password)).session;
  };
  const [admin, library, kaprodi] = [await staffSession(null), await staffSession("perpustakaan"), await staffSession("kaprodi")];
  await photoOf(undefined, 401);
  await photoOf(cookies, 200);
  await photoOf(admin, 200);
  await photoOf(admin, 404, "tidak-ada");
  await photoOf(other, 404);
  await photoOf(library, 404);
  // Once the student has applied, verifiers may see the photo. A Kaprodi only within the own program.
  const program = "IF";
  await db.update(users).set({ verifierStudyProgramCode: program }).where(eq(users.email, "kaprodi@example.test"));
  await db.insert(yudisiumPeriods).values({ id: "avatar-period", code: "AVATAR-QA", name: "Avatar QA", isActive: false });
  await db.insert(yudisiumApplications).values({ id: "avatar-application", studentId: id, periodId: "avatar-period", requirementsSnapshot: {} });
  await db.update(users).set({ nim: "3012319901", studyProgramCode: program }).where(eq(users.id, id));
  await photoOf(library, 200);
  await photoOf(kaprodi, 200);
  await db.update(users).set({ studyProgramCode: "SI" }).where(eq(users.id, id));
  await photoOf(kaprodi, 404);
  await db.delete(yudisiumApplications).where(eq(yudisiumApplications.id, "avatar-application"));
  await db.delete(yudisiumPeriods).where(eq(yudisiumPeriods.id, "avatar-period"));
  await db.update(users).set({ nim: null, studyProgramCode: null }).where(eq(users.id, id));

  const replaced = await settings(await call("uploadAccountAvatar", 200, upload));
  assert.deepEqual(photos(), [avatarKey(id, new Date(replaced.avatarUpdatedAt))], "The replaced photo is removed");
  memory.failing.put = true;
  await call("uploadAccountAvatar", 503, upload);
  memory.failing.put = false;
  assert.equal((await settings(await call("accountSettings", 200, { cookies }))).avatarUpdatedAt, replaced.avatarUpdatedAt, "A failed upload keeps the current photo");
  // A photo from before the move is still read from the database.
  memory.files.delete(photos()[0]);
  await call("accountAvatar", 404, { cookies });
  await db.update(userProfiles).set({ avatar: PNG }).where(eq(userProfiles.userId, id));
  await call("accountAvatar", 200, { cookies });
  assert.equal((await settings(await call("deleteAccountAvatar", 200, { cookies }))).avatarUpdatedAt, null);
  assert.deepEqual(photos(), []);
  await call("accountAvatar", 404, { cookies });
  const [row] = await db.select().from(userProfiles).where(eq(userProfiles.userId, id));
  assert.equal(row.avatar, null);
  assert.equal((await settings(await call("updateAccountContact", 200, { cookies, input: { phone: null } }))).phone, null);

  await db.insert(authVerifications).values({
    id: "password-reset:" + id, identifier: "password-reset:settings-fixture", value: id, expiresAt: new Date(Date.now() + 60_000),
  });
  await call("changeAccountPassword", 403, { cookies, input: { currentPassword: second, password: second } });
  await call("changeAccountPassword", 422, { cookies, input: { currentPassword: first, password: first } });
  await call("changeAccountPassword", 422, { cookies, input: { currentPassword: first, password: "password1!" } });
  await call("changeAccountPassword", 422, { cookies, input: { currentPassword: first, password: "short" } });
  await client("me", 200, { cookies: elsewhere });
  await call("changeAccountPassword", 204, { cookies, input: { currentPassword: first, password: second } });
  await client("me", 200, { cookies });
  await client("me", 401, { cookies: elsewhere });
  await client("me", 200, { cookies: other });
  assert.equal((await db.select().from(authVerifications).where(eq(authVerifications.id, "password-reset:" + id))).length, 0);
  await client("signIn", 401, { input: { email, password: first } });
  await signIn(client, email, second);
}
