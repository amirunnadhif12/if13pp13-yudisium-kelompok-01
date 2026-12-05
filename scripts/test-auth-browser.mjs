import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { verifierUnits } from "../src/server/auth/policy.ts";
import { provisionStaff } from "../src/server/auth/provision.ts";
import { connectDatabase } from "../src/server/db/index.ts";

const studentDashboard = "/dashboard/mahasiswa";
const signInPath = "/sign-in";
const saveProfileLabel = "Simpan & Lanjutkan ke Portal";

function action(page, path, method, click) {
  return Promise.all([
    page.waitForResponse((response) =>
      new URL(response.url()).pathname === path && response.request().method() === method),
    click(),
  ]).then(([response]) => response);
}

async function fillSignIn(page, origin, { email, password }) {
  await page.goto(origin + signInPath);
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  return action(page, "/api/auth/sign-in", "POST", () => page.getByRole("button", { name: "Masuk", exact: true }).click());
}

async function fillOnboarding(page, name) {
  await page.locator("#onboarding-name").fill(name);
  await page.locator("#onboarding-nim").fill("107001");
  await page.locator("#onboarding-prodi").selectOption("SI");
}

function saveProfile(page) {
  return action(page, "/api/students/me/profile", "PUT", () => page.getByRole("button", { name: saveProfileLabel }).click());
}

function verifierDashboard(unit) {
  return `/dashboard/verifikator/${unit}`;
}

async function verifyStudent(browser, origin) {
  const context = await browser.newContext();
  try {
    const email = "browser-student@example.test";
    const password = `Student!${randomBytes(12).toString("hex")}`;
    const page = await context.newPage();
    await page.goto(origin + studentDashboard);
    await page.waitForURL(origin + signInPath);

    await page.goto(origin + "/sign-up");
    await page.locator("#sign-up-name").fill("Mahasiswa Browser");
    await page.locator("#sign-up-email").fill(email);
    await page.locator("#sign-up-password").fill(password);
    await page.locator("#sign-up-confirm-password").fill(password);
    const register = await action(page, "/api/auth/sign-up", "POST", () =>
      page.getByRole("button", { name: "Daftar Akun Mahasiswa", exact: true }).click());
    assert.equal(register.status(), 201);
    await page.waitForURL(origin + "/sign-in?registered=1");

    const denied = await fillSignIn(page, origin, { email, password: "Wrong-password!" });
    assert.equal(denied.status(), 401);
    await page.getByRole("alert").filter({ hasText: "Email atau kata sandi tidak" }).waitFor();

    const login = await fillSignIn(page, origin, { email, password });
    assert.equal(login.status(), 200);
    const { data: user } = await login.json();
    assert.equal(user.role, "mahasiswa");
    assert.equal(user.profileComplete, false);
    await page.waitForURL(origin + "/onboarding");
    await page.goto(origin + studentDashboard);
    await page.waitForURL(origin + "/onboarding");

    const staleTab = await context.newPage();
    let staleSaveRequests = 0;
    staleTab.on("request", (request) => {
      if (request.method() === "PUT" && new URL(request.url()).pathname === "/api/students/me/profile") {
        staleSaveRequests++;
      }
    });
    await staleTab.goto(origin + "/onboarding");
    await fillOnboarding(staleTab, "Perubahan Tab Lama");
    await fillOnboarding(page, "Profil Pertama");
    assert.equal((await saveProfile(page)).status(), 200);
    await page.waitForURL(origin + studentDashboard);

    const repeated = await saveProfile(staleTab);
    assert.equal(repeated.status(), 409);
    assert.equal((await repeated.json()).error.code, "PROFILE_ALREADY_COMPLETED");
    await staleTab.getByRole("alert").getByText("Profil sudah dilengkapi di tab lain. Perubahan dari tab ini tidak disimpan.").waitFor();
    assert.equal(staleTab.url(), origin + "/onboarding");
    assert.equal(await staleTab.locator("#onboarding-name").isDisabled(), true);
    await staleTab.getByRole("button", { name: "Lanjutkan ke Portal", exact: true }).click();
    await staleTab.waitForURL(origin + studentDashboard);
    await staleTab.getByText("Profil Pertama", { exact: true }).waitFor();
    assert.equal(staleSaveRequests, 1);

    await page.goto(origin + "/dashboard/admin");
    await page.waitForURL(origin + studentDashboard);
    const logout = await action(page, "/api/auth/logout", "POST", () => page.getByRole("button", { name: "Keluar", exact: true }).click());
    assert.equal(logout.status(), 204);
    await page.waitForURL(origin + signInPath);
    await staleTab.reload();
    await staleTab.waitForURL(origin + signInPath);
    console.log("PASS: browser registration, invalid and valid sign-in, onboarding in two tabs, role guard and logout");
  } finally {
    await context.close();
  }
}

async function verifyStaff(browser, origin, staff) {
  for (const member of staff) {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      const expected = member.verifierUnit ? verifierDashboard(member.verifierUnit) : "/dashboard/admin";
      const response = await fillSignIn(page, origin, member);
      assert.equal(response.status(), 200);
      const { data: user } = await response.json();
      assert.equal(user.role, member.role);
      assert.equal(user.verifierUnit, member.verifierUnit);
      assert.equal(user.nextPath, expected);
      await page.waitForURL(origin + expected);

      const otherDashboards = [studentDashboard, "/dashboard/admin", ...verifierUnits.map(verifierDashboard)];
      for (const path of otherDashboards.filter((path) => path !== expected)) {
        await page.goto(origin + path);
        await page.waitForURL(origin + expected);
      }
      console.log(`PASS: browser dashboard and cross-role/unit guard for ${member.verifierUnit ?? member.role}`);
    } finally {
      await context.close();
    }
  }
}

export async function runAuthBrowserSmoke(origin, databaseUrl) {
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.YUDISIUM_PLAYWRIGHT_MODULE);
  const staff = [null, ...verifierUnits].map((unit) => ({
    name: `Browser ${unit ?? "Admin"}`,
    email: `browser-${unit ?? "admin"}@example.test`,
    password: randomBytes(32).toString("base64url"),
    role: unit ? "verifikator" : "admin",
    verifierUnit: unit,
  }));
  const { db, close } = connectDatabase(databaseUrl);
  try {
    assert.equal((await provisionStaff(db, staff)).created, staff.length);
  } finally {
    await close();
  }

  const browser = await chromium.launch({ executablePath: process.env.YUDISIUM_CHROMIUM_PATH });
  try {
    await verifyStudent(browser, origin);
    await verifyStaff(browser, origin, staff);
  } finally {
    await browser.close();
  }
}
