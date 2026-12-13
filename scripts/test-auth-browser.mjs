import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { setTimeout } from "node:timers/promises";
import { verifierUnits } from "../src/server/auth/policy.ts";
import { provisionStaff } from "../src/server/auth/provision.ts";
import { connectDatabase } from "../src/server/db/index.ts";
import { authAccounts } from "../src/server/db/schema.ts";

const studentDashboard = "/dashboard/mahasiswa";
const signInPath = "/sign-in";
const saveProfileLabel = "Simpan & Lanjutkan ke Portal";
const onboardingNim = "3022510799";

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
  await page.locator("#onboarding-nim").fill(onboardingNim);
  const studyProgram = page.getByRole("combobox", { name: "Program Studi" });
  if (!(await studyProgram.innerText()).includes("Sistem Informasi (SI)")) {
    await studyProgram.click();
    await page.getByRole("option", { name: "Sistem Informasi (SI)", exact: true }).click();
  }
}

function saveProfile(page) {
  return action(page, "/api/students/me/profile", "PUT", () => page.getByRole("button", { name: saveProfileLabel }).click());
}

function verifierDashboard(unit) {
  return `/dashboard/verifikator/${unit}`;
}

async function verifyAuthLayout(page, heading) {
  const photo = page.getByRole("img", { name: "Ilustrasi wisudawan di kampus UISI" });
  for (const width of [1440, 1024, 1023, 720, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole("heading", { name: heading, level: 1 }).waitFor();
    assert.equal(await photo.isVisible(), width >= 1024);
    const main = page.getByRole("main").filter({ has: page.getByRole("heading", { name: heading, level: 1 }) });
    const sizes = await main.evaluate((main) => {
      const panel = main.getBoundingClientRect();
      return {
        main: panel.width,
        viewportHeight: window.innerHeight,
        panelLeft: panel.left,
        form: main.querySelector("form").getBoundingClientRect().width,
        shell: main.parentElement.getBoundingClientRect().width,
        view: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
      };
    });
    assert.ok(sizes.scroll <= sizes.view, `horizontal overflow at ${width}px`);
    assert.ok(sizes.form <= 440);
    assert.ok(Math.abs(sizes.main / sizes.shell - (width >= 1024 ? 0.6 : 1)) < 0.02);
    if (width >= 1024) {
      const bounds = await photo.boundingBox();
      assert.ok(Math.abs(bounds.x + bounds.width - sizes.panelLeft) <= 1);
      assert.ok(Math.abs(bounds.height - sizes.viewportHeight) <= 1);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function verifyAuthSwitchLinks(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1480, height: 780 } });
  try {
    await page.goto(origin + signInPath);
    for (const [label, destination] of [["Daftar sekarang", "/sign-up"], ["Masuk", signInPath]]) {
      const link = page.getByRole("link", { name: label, exact: true });
      await link.hover();
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      const resting = await link.boundingBox();
      assert.ok(resting.width > 0 && resting.height >= 44);

      await page.mouse.down();
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.deepEqual(await link.boundingBox(), resting, `${label} must keep its hit area when pressed`);
      await page.mouse.move(0, 0);
      await page.mouse.up();
      assert.deepEqual(await link.boundingBox(), resting, `${label} must stay visible after a canceled click`);
      await link.focus();
      await link.press("Enter");
      await page.waitForURL(origin + destination);
    }
    console.log("PASS: auth switch links stay in place on press and support keyboard navigation");
  } finally {
    await page.close();
  }
}

async function verifySessionRetry(page, origin) {
  let failSession;
  const pendingSession = new Promise((resolve) => { failSession = resolve; });
  await page.route("**/api/auth/me", async (route) => {
    await pendingSession;
    await route.fulfill({ status: 503, json: {} });
  }, { times: 1 });
  await page.goto(origin + "/dashboard");
  await page.getByRole("status").getByText("Memeriksa sesi…").waitFor();
  failSession();
  await page.getByRole("alert").waitFor();
  await page.getByRole("button", { name: "Coba lagi", exact: true }).click();
  await page.waitForURL(origin + signInPath);
}

async function verifyGoogleLink(page, origin, databaseUrl, userId) {
  let failCheck;
  const pendingCheck = new Promise((resolve) => { failCheck = resolve; });
  await page.route("**/api/auth/google/link-status", async (route) => {
    await pendingCheck;
    await route.fulfill({ status: 503, json: {} });
  }, { times: 1 });

  await page.goto(origin + "/auth/link?status=linked");
  await page.getByRole("status").getByText("Memeriksa status penautan Google…").waitFor();
  assert.equal(await page.locator("#link-password").count(), 0);
  failCheck();
  await page.getByRole("alert").getByText("Status penautan Google belum dapat diperiksa.").waitFor();
  await page.getByRole("button", { name: "Coba lagi", exact: true }).click();
  await page.locator("#link-password").fill("Wrong-password!");
  const result = await action(page, "/api/auth/google/link", "POST", () =>
    page.getByRole("button", { name: "Verifikasi & lanjutkan ke Google" }).click());
  assert.equal(result.status(), 403);
  assert.equal((await result.json()).error.code, "REAUTHENTICATION_FAILED");
  await page.getByText("Kata sandi tidak sesuai.", { exact: true }).waitFor();

  const { db, close } = connectDatabase(databaseUrl);
  try {
    await db.insert(authAccounts).values({
      id: randomUUID(),
      userId,
      providerId: "google",
      accountId: `browser-fixture-${userId}`,
    });
  } finally {
    await close();
  }

  await page.reload();
  await page.getByText("Akun Google sudah tertaut. Anda dapat menggunakannya untuk masuk.", { exact: true }).waitFor();
  assert.equal(await page.locator("#link-password").count(), 0);
  const linkStatus = await page.request.get(origin + "/api/auth/google/link-status");
  assert.deepEqual((await linkStatus.json()).data, { canLinkGoogle: false, hasLocalPassword: true, googleLinked: true });
  await page.getByRole("link", { name: "Kembali ke portal" }).click();
  await page.waitForURL(origin + studentDashboard);
  assert.equal(await page.getByRole("link", { name: "Tautkan Google" }).count(), 0);
  await Promise.all([
    page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/google/link-status"),
    page.reload(),
  ]);
  assert.equal(await page.getByRole("link", { name: "Tautkan Google" }).count(), 0);
}

async function verifyStudent(browser, origin, databaseUrl, readCode) {
  const context = await browser.newContext();
  try {
    const email = "browser-student@example.test";
    const password = `Student! ${randomBytes(12).toString("hex")}`;
    const page = await context.newPage();
    await page.goto(origin + studentDashboard);
    await page.waitForURL(origin + signInPath);
    await page.locator("#sign-in-email").waitFor();
    await verifySessionRetry(page, origin);
    await verifyAuthLayout(page, "Masuk ke SIYudisium");

    await page.goto(origin + "/sign-up");
    await verifyAuthLayout(page, "Daftar akun Mahasiswa");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "sign-up-name");
    assert.equal(await page.locator("#sign-up-name").evaluate((field) => getComputedStyle(field).outlineColor), "rgb(82, 100, 123)");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "sign-up-email");
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement.id), "sign-up-password");
    const passwordToggle = page.getByRole("button", { name: "Tampilkan kata sandi", exact: true });
    const tooltip = page.locator('[data-slot="password-tooltip"]');
    await passwordToggle.hover();
    await page.waitForTimeout(650);
    assert.equal(await tooltip.count(), 0, "The tooltip must stay closed while the password field has focus");
    await page.keyboard.press("Tab");
    await tooltip.filter({ hasText: "Tampilkan kata sandi" }).waitFor();
    await page.keyboard.press("Escape");
    await tooltip.waitFor({ state: "hidden" });
    await page.keyboard.press("Enter");
    assert.equal(await page.locator("#sign-up-password").getAttribute("type"), "text");
    await page.keyboard.press("Space");
    assert.equal(await page.locator("#sign-up-password").getAttribute("type"), "password");

    await page.setViewportSize({ width: 1480, height: 780 });
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    const photo = page.getByRole("img", { name: "Ilustrasi wisudawan di kampus UISI" });
    const signUpHeight = () => photo.evaluate((image) => ({
      image: image.getBoundingClientRect().height,
      document: document.documentElement.scrollHeight,
    }));
    const emptyPasswordHeight = await signUpHeight();
    await page.locator("#sign-up-password").fill("Ab1!");
    await page.getByText("Kata sandi minimal 8 karakter.", { exact: true }).waitFor();
    await page.getByText("Kekuatan kata sandi: Lemah", { exact: true }).waitFor();
    assert.deepEqual(await signUpHeight(), emptyPasswordHeight, "Weak password feedback must keep the layout stable");

    const photoBeforeErrors = await photo.boundingBox();
    await page.getByRole("button", { name: "Daftar Akun Mahasiswa", exact: true }).click();
    await page.locator("#sign-up-name-error").waitFor();
    await page.waitForFunction((before) => document.documentElement.scrollHeight > before + 56, emptyPasswordHeight.document);
    assert.deepEqual(await photo.boundingBox(), photoBeforeErrors, "Validation overflow must keep the illustration in place");

    await page.setViewportSize({ width: 1440, height: 900 });
    for (const value of [" Abc1!long", "Abc1!long "]) {
      await page.locator("#sign-up-password").fill(value);
      await page.getByText("Kata sandi tidak boleh diawali atau diakhiri spasi.", { exact: true }).waitFor();
      assert.equal(await page.getByText("Kekuatan kata sandi:", { exact: false }).count(), 0);
    }
    await page.locator("#sign-up-password").fill("Password1!");
    await page.getByText("Kekuatan kata sandi: Lemah", { exact: true }).waitFor();
    await page.getByText("Hindari nama, kata umum, dan pola yang mudah ditebak.", { exact: true }).waitFor();
    await page.locator("#sign-up-password").fill("a7t9n2r4");
    await page.getByText("Kekuatan kata sandi: Sedang", { exact: true }).waitFor();
    await page.locator("#sign-up-password").fill(password);
    await page.getByText("Kekuatan kata sandi: Kuat", { exact: true }).waitFor();
    const confirmPassword = page.locator("#sign-up-confirm-password");
    const mismatch = page.getByText("Konfirmasi kata sandi tidak cocok.", { exact: true });
    await confirmPassword.fill("wrong");
    assert.equal(await mismatch.isVisible(), false);
    await mismatch.waitFor();
    await confirmPassword.fill("wrong again");
    await confirmPassword.blur();
    await mismatch.waitFor();
    await page.locator("#sign-up-name").fill("Mahasiswa Browser");
    await page.locator("#sign-up-email").fill(email);
    await page.locator("#sign-up-password").fill(password);
    await page.locator("#sign-up-confirm-password").fill(password);
    await page.getByRole("button", { name: "Tampilkan kata sandi", exact: true }).click();
    const register = await action(page, "/api/auth/sign-up", "POST", () =>
      page.getByRole("button", { name: "Daftar Akun Mahasiswa", exact: true }).click());
    assert.equal(register.status(), 201);
    await page.waitForURL(origin + "/verify-email");
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 390, height: 844 });
    const otp = page.getByLabel("Kode verifikasi", { exact: true });
    await otp.waitFor();
    assert.equal(await page.locator('[data-slot="input-otp-slot"]:visible').count(), 6);
    const resend = await action(page, "/api/auth/email/resend", "POST", () =>
      page.getByRole("button", { name: "Kirim ulang kode" }).click());
    assert.equal(resend.status(), 429);
    await page.getByText("Coba minta kode lagi dalam sekitar 2 menit.", { exact: true }).waitFor();
    const code = readCode(email);
    assert.ok(code);
    await otp.fill("123456");
    assert.ok(await page.locator('[data-slot="input-otp-slot"]').evaluateAll((slots) =>
      slots.length === 6 && slots.every((slot) => {
        const digit = slot.querySelector("span");
        const box = slot.getBoundingClientRect();
        const glyph = digit?.getBoundingClientRect();
        return glyph && Math.abs((glyph.left + glyph.right) / 2 - (box.left + box.right) / 2) < 1;
      })));
    await otp.fill(code);
    await page.setViewportSize(viewport);
    const verify = await action(page, "/api/auth/email/verify", "POST", () =>
      page.getByRole("button", { name: "Verifikasi email", exact: true }).click());
    assert.equal(verify.status(), 200);
    await page.waitForURL(origin + signInPath);
    const confirmation = page.locator('[data-toast-variant="success"]').getByText("Email terverifikasi. Masuk untuk melengkapi profil akademik.");
    await confirmation.waitFor();
    const confirmationBounds = await page.locator("[data-toast-viewport]").boundingBox();
    const heading = page.getByRole("heading", { name: "Masuk ke SIYudisium" });
    await heading.evaluate(async (element) => {
      const animations = [];
      for (let node = element; node; node = node.parentElement) animations.push(...node.getAnimations());
      await Promise.allSettled(animations
        .filter(({ effect }) => effect && Number.isFinite(effect.getComputedTiming().endTime))
        .map((animation) => animation.finished));
    });
    const signInHeading = await heading.boundingBox();
    const illustration = await page.getByRole("img", { name: "Ilustrasi wisudawan di kampus UISI" }).boundingBox();
    assert.equal(illustration.y, 0, "Registration toast must not push the illustration down");
    assert.ok(confirmationBounds.y + confirmationBounds.height <= signInHeading.y, "Toast must stay above the sign-in form");
    assert.equal(await page.locator("#sign-in-email").inputValue(), email);
    await page.getByRole("button", { name: "Tutup notifikasi" }).click();
    await page.locator("[data-toast-viewport]").waitFor({ state: "hidden" });
    assert.deepEqual(await heading.boundingBox(), signInHeading, "Toast dismissal must not move the sign-in form");
    await page.getByRole("link", { name: "Daftar sekarang" }).click();
    await page.waitForURL(origin + "/sign-up");
    const restoredFields = page.locator("form:visible input");
    await restoredFields.first().waitFor();
    assert.deepEqual(await restoredFields.evaluateAll((fields) => fields.map((field) => field.value)), ["", "", "", ""]);
    assert.equal(await page.locator("#sign-up-password:visible").getAttribute("type"), "password");
    assert.ok(await page.getByRole("button", { name: "Daftar Akun Mahasiswa", exact: true }).isEnabled());
    await page.getByRole("link", { name: "Masuk", exact: true }).click();
    await page.waitForURL(origin + signInPath);
    await page.reload();
    await page.locator("#sign-in-email").waitFor();
    assert.equal(await confirmation.count(), 0);
    assert.equal(await page.locator("#sign-in-email").inputValue(), "");
    await page.goto(origin + "/sign-in?registered=1");
    await page.locator("#sign-in-email").waitFor();
    assert.equal(await confirmation.count(), 0);

    const denied = await fillSignIn(page, origin, { email, password: "Wrong-password!" });
    assert.equal(denied.status(), 401);
    await page.getByRole("alert").filter({ hasText: "Email atau kata sandi tidak" }).waitFor();

    const login = await fillSignIn(page, origin, { email, password });
    assert.equal(login.status(), 200);
    const { data: user } = await login.json();
    assert.equal(user.role, "mahasiswa");
    assert.equal(user.profileComplete, false);
    await page.waitForURL(origin + "/onboarding");
    await page.getByRole("combobox", { name: "Program Studi" }).waitFor();

    let failPrograms;
    const pendingPrograms = new Promise((resolve) => { failPrograms = resolve; });
    await page.route("**/api/students/study-programs", async (route) => {
      await pendingPrograms;
      await route.fulfill({ status: 503, json: {} });
    }, { times: 1 });
    await page.reload();
    await page.getByRole("status").getByText("Memuat daftar Program Studi…").waitFor();
    failPrograms();
    await page.getByRole("alert").getByText("Gagal memuat daftar Program Studi.").waitFor();
    assert.equal(await page.getByRole("button", { name: saveProfileLabel }).isDisabled(), true);
    await page.getByRole("button", { name: "Coba lagi", exact: true }).click();
    await page.getByRole("combobox", { name: "Program Studi" }).waitFor();
    await page.getByRole("button", { name: saveProfileLabel }).click();
    await page.getByText("NIM wajib diisi.", { exact: true }).waitFor();
    await page.waitForFunction(() => document.activeElement.id === "onboarding-nim");
    assert.equal(await page.locator("#onboarding-nim").getAttribute("aria-describedby"), "onboarding-nim-hint onboarding-nim-error");

    const layout = page.viewportSize();
    await page.setViewportSize({ width: 1440, height: 900 });
    const guidance = page.getByRole("complementary", { name: "Periksa data profil" });
    await guidance.waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await guidance.waitFor({ state: "hidden" });
    const nim = page.locator("#onboarding-nim");
    await nim.fill("30a2-2510x799");
    assert.equal(await nim.inputValue(), onboardingNim);
    assert.equal(await nim.getAttribute("inputmode"), "numeric");
    await page.getByRole("button", { name: saveProfileLabel }).click();
    const program = page.getByRole("combobox", { name: "Program Studi" });
    await page.getByText("Silakan pilih Program Studi Anda.", { exact: true }).waitFor();
    await page.waitForFunction(() => document.activeElement.id === "onboarding-prodi");
    assert.equal(await program.getAttribute("aria-describedby"), "onboarding-prodi-error");
    await program.press("ArrowDown");
    const list = page.getByRole("listbox", { name: "Program Studi" });
    await list.waitFor();
    await page.keyboard.press("Escape");
    await list.waitFor({ state: "hidden" });
    await page.waitForFunction(() => document.activeElement.id === "onboarding-prodi");
    await program.press("ArrowDown");
    await list.waitFor();
    await page.keyboard.press("s");
    await page.keyboard.press("Enter");
    await list.waitFor({ state: "hidden" });
    assert.match(await program.innerText(), /Sistem Informasi \(SI\)/);
    assert.equal(await program.getAttribute("aria-invalid"), "false");
    await nim.fill("3012510799");
    await page.getByRole("button", { name: saveProfileLabel }).click();
    await page.getByText("NIM untuk Program Studi yang dipilih harus diawali 302.", { exact: true }).waitFor();
    await page.waitForFunction(() => document.activeElement.id === "onboarding-nim");
    await nim.fill(onboardingNim);
    await page.setViewportSize(layout);

    const expiredTab = await context.newPage();
    await expiredTab.route("**/api/students/me/profile", async (route) => {
      await route.fulfill({ status: 401, json: { error: { code: "UNAUTHENTICATED" } } });
    }, { times: 1 });
    await expiredTab.goto(origin + "/onboarding");
    await fillOnboarding(expiredTab, "Sesi kedaluwarsa");
    assert.equal((await saveProfile(expiredTab)).status(), 401);
    await expiredTab.waitForURL(origin + signInPath);
    await expiredTab.getByRole("heading", { name: "Masuk ke SIYudisium", level: 1 }).waitFor();
    await expiredTab.close();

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
    await page.locator('[data-toast-variant="success"]').getByText("Profil tersimpan.", { exact: true }).waitFor();
    const toastBounds = await page.locator("[data-toast-viewport]").boundingBox();
    const headerBounds = await page.getByRole("banner").boundingBox();
    const portalBounds = await page.getByRole("heading", { name: "Portal Mahasiswa", level: 1 }).boundingBox();
    assert.ok(toastBounds && headerBounds && portalBounds);
    assert.ok(headerBounds.width - (toastBounds.x + toastBounds.width) <= 32, "Toast aligns to the viewport edge");
    await page.waitForFunction(() => {
      const toast = document.querySelector("[data-toast-viewport]")?.getBoundingClientRect();
      const header = document.querySelector("header")?.getBoundingClientRect();
      return toast && header && Math.abs(toast.top - header.bottom - 16) < 0.5
        && Math.abs(document.documentElement.clientWidth - toast.right) < 1;
    });
    await page.getByRole("button", { name: "Tutup notifikasi" }).click();
    await page.locator("[data-toast-viewport]").waitFor({ state: "hidden" });
    assert.deepEqual(await page.getByRole("heading", { name: "Portal Mahasiswa", level: 1 }).boundingBox(), portalBounds);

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
    await page.getByRole("link", { name: "Tautkan Google" }).waitFor();
    await verifyGoogleLink(page, origin, databaseUrl, user.id);
    const logout = await action(page, "/api/auth/logout", "POST", () => page.getByRole("button", { name: "Keluar", exact: true }).click());
    assert.equal(logout.status(), 204);
    await page.waitForURL(origin + signInPath);
    await staleTab.reload();
    await staleTab.waitForURL(origin + signInPath);
    console.log("PASS: browser auth layout, keyboard focus, password rules, registration, sign-in, session and catalog retry, onboarding 401 and 409, Google linking states, role guard and logout");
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
      const destination = member.role === "admin" ? "/dashboard/admin/users" : expected;
      await page.waitForURL(origin + destination);

      const otherDashboards = [studentDashboard, "/dashboard/admin", ...verifierUnits.map(verifierDashboard)];
      for (const path of otherDashboards.filter((path) => path !== expected)) {
        await page.goto(origin + path);
        await page.waitForURL(origin + destination);
      }
      console.log(`PASS: browser dashboard and cross-role/unit guard for ${member.verifierUnit ?? member.role}`);
    } finally {
      await context.close();
    }
  }
}

export async function runPasswordResetBrowserSmoke(origin, email, readLink) {
  const require = createRequire(import.meta.url);
  const { chromium } = require(process.env.YUDISIUM_PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({ executablePath: process.env.YUDISIUM_CHROMIUM_PATH });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(origin + "/sign-in");
    await page.getByRole("link", { name: "Lupa kata sandi?" }).click();
    await page.getByRole("heading", { name: "Lupa kata sandi" }).waitFor();
    const recovery = page.getByRole("link", { name: "Pulihkan akun Google" });
    const back = page.getByRole("link", { name: "Kembali ke halaman masuk" });
    assert.equal(await recovery.getAttribute("href"), "https://accounts.google.com/signin/recovery");
    assert.equal(await recovery.getAttribute("class"), await back.getAttribute("class"));
    await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
    const response = await action(page, "/api/auth/password/request-reset", "POST",
      () => page.getByRole("button", { name: "Kirim tautan reset" }).click());
    assert.equal(response.status(), 202);
    await page.getByText("Permintaan diterima", { exact: true }).waitFor();
    await page.getByText(/Jika akun Anda hanya memakai Google, tautan reset tidak dikirim/).waitFor();
    const retry = await action(page, "/api/auth/password/request-reset", "POST",
      () => page.getByRole("button", { name: "Kirim tautan reset" }).click());
    assert.equal(retry.status(), 429);
    await page.getByText("Tunggu sekitar 5 menit sebelum meminta tautan lagi.").waitFor();
    for (let attempt = 0; !readLink() && attempt < 50; attempt++) await setTimeout(100);
    const link = readLink();
    assert.ok(link);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(link.href);
    const password = "Browser Reset!Passphrase";
    const formPassword = page.locator("#new-password");
    const confirmation = page.locator("#confirm-new-password");
    await formPassword.fill("Password1!");
    await page.getByText("Kekuatan kata sandi: Lemah", { exact: true }).waitFor();
    await confirmation.fill("Password1!");
    const blocked = await action(page, "/api/auth/password/reset", "POST",
      () => page.getByRole("button", { name: "Simpan kata sandi" }).click());
    assert.equal(blocked.status(), 422);
    await page.getByText("Kata sandi ini terlalu umum. Pilih kata sandi lain.", { exact: true }).waitFor();
    await formPassword.fill(password);
    await page.getByText("Kekuatan kata sandi: Kuat", { exact: true }).waitFor();
    await confirmation.fill("Different!Passphrase");
    await page.getByRole("button", { name: "Simpan kata sandi" }).click();
    await page.getByText("Konfirmasi harus sama dengan kata sandi baru.").waitFor();
    assert.equal(await page.locator(":focus").getAttribute("id"), "confirm-new-password");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await confirmation.fill(password);
    const reset = await action(page, "/api/auth/password/reset", "POST",
      () => page.getByRole("button", { name: "Simpan kata sandi" }).click());
    assert.equal(reset.status(), 204);
    await page.getByText("Kata sandi diperbarui").waitFor();
    assert.equal(new URL(page.url()).hash, "");
    await page.getByRole("link", { name: "Masuk", exact: true }).click();
    await page.waitForURL(origin + "/sign-in");
    await page.goto(origin + "/reset-password");
    await page.getByRole("link", { name: "Minta tautan baru" }).waitFor();
    console.log("PASS: password reset browser flow at desktop and mobile");
  } finally {
    await browser.close();
  }
}

async function verifyBrandedLoading(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
  const sessionRoute = "**/api/auth/me";
  try {
    await page.addInitScript(() => {
      window.brandLoaderShown = false;
      new MutationObserver(() => {
        if (document.querySelector("[data-branded-loading][data-loading-active]")) window.brandLoaderShown = true;
      }).observe(document, { childList: true, subtree: true });
    });
    await page.route(sessionRoute, (route) => route.fulfill({ status: 401 }));
    await page.goto(origin + signInPath);
    await page.getByRole("heading", { name: "Masuk ke SIYudisium" }).waitFor();
    assert.equal(await page.evaluate(() => window.brandLoaderShown), false);
    await page.unroute(sessionRoute);

    let release;
    let response = new Promise((resolve) => { release = resolve; });
    await page.route(sessionRoute, async (route) => {
      await route.fulfill(await response).catch(() => {});
    });
    await page.goto(origin + signInPath, { waitUntil: "domcontentloaded" });
    const overlay = page.locator('[data-branded-loading="fullscreen"]');
    await overlay.getByRole("status").getByText("Memeriksa sesi SIYudisium", { exact: true }).waitFor();
    assert.equal(await overlay.getByRole("progressbar").getAttribute("aria-valuenow"), null);
    await overlay.locator(".branded-loading-symbol img").evaluate((logo) => logo.decode());
    assert.match(await overlay.locator(".branded-loading-symbol img").getAttribute("src"), /LogoSIYudisium2\.png/);
    const phases = await overlay.locator(".branded-loading-wordmark").evaluate((wordmark) => {
      const animation = wordmark.getAnimations()[0];
      const duration = Number(animation.effect.getTiming().duration);
      return [0, 0.5, 0.95].map((phase) => {
        animation.currentTime = duration * phase;
        return getComputedStyle(wordmark).opacity;
      });
    });
    assert.deepEqual(phases, ["0", "1", "0"]);
    const symbolPhases = await overlay.locator(".branded-loading-symbol").evaluate((symbol) => {
      const animation = symbol.getAnimations()[0];
      const duration = Number(animation.effect.getTiming().duration);
      return [0, 0.5, 0.95].map((phase) => {
        animation.currentTime = duration * phase;
        const style = getComputedStyle(symbol);
        return { opacity: style.opacity, x: new DOMMatrixReadOnly(style.transform).m41 };
      });
    });
    assert.deepEqual(symbolPhases.map(({ opacity }) => opacity), ["1", "1", "1"]);
    assert.equal(symbolPhases[1].x, 0);
    assert.ok(symbolPhases[0].x > 0 && symbolPhases[2].x === symbolPhases[0].x);
    assert.match(await overlay.locator(".branded-loading-wordmark img").evaluate(async (logo) => {
      await logo.decode();
      return logo.currentSrc;
    }), /LogoSIYudisium1\.png$/);
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute("data-branded-loading")), true);
    if (process.env.YUDISIUM_LOADING_CAPTURE_DIR) {
      await overlay.locator(".branded-loading-lockup").evaluate((lockup) => {
        for (const animation of lockup.getAnimations({ subtree: true })) {
          animation.currentTime = 1600;
          animation.pause();
        }
      });
      await page.screenshot({ path: `${process.env.YUDISIUM_LOADING_CAPTURE_DIR}/loading-desktop.png` });
    }
    release({ status: 401 });
    await overlay.waitFor({ state: "hidden" });
    await page.getByLabel("Email", { exact: true }).focus();
    assert.equal(await page.locator(":focus").getAttribute("id"), "sign-in-email");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    response = new Promise((resolve) => { release = resolve; });
    await page.goto(origin + "/dashboard", { waitUntil: "domcontentloaded" });
    await overlay.getByText("Memeriksa akses portal", { exact: true }).waitFor();
    assert.equal(await overlay.locator(".branded-loading-symbol").evaluate((symbol) => getComputedStyle(symbol).animationName), "none");
    assert.equal(await overlay.locator(".branded-loading-wordmark").evaluate((wordmark) => getComputedStyle(wordmark).opacity), "1");
    assert.match(await overlay.locator(".branded-loading-wordmark img").evaluate(async (logo) => {
      await logo.decode();
      return logo.currentSrc;
    }), /LogoSIYudisium3\.png$/);
    assert.equal(await overlay.locator(".branded-loading-panel").evaluate((panel) => getComputedStyle(panel).backgroundColor), "rgb(33, 29, 27)");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal((await overlay.boundingBox()).width, 390);
    if (process.env.YUDISIUM_LOADING_CAPTURE_DIR) {
      await page.screenshot({ path: `${process.env.YUDISIUM_LOADING_CAPTURE_DIR}/loading-mobile.png` });
    }
    release({ status: 503 });
    await overlay.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Coba lagi" }).waitFor();

    response = new Promise((resolve) => { release = resolve; });
    await page.getByRole("button", { name: "Coba lagi" }).click();
    await overlay.waitFor();
    const releaseCancelled = release;
    response = Promise.resolve({ status: 401 });
    await page.goto(origin + "/forgot-password", { waitUntil: "domcontentloaded" });
    releaseCancelled({ status: 401 });
    await page.getByRole("heading", { name: "Lupa kata sandi" }).waitFor();
    assert.equal(await overlay.count(), 0);
    console.log("PASS: branded loading delay, logo, keyboard, failure, navigation, dark mode and reduced motion");
  } finally {
    await page.close();
  }
}

export async function runAuthBrowserSmoke(origin, databaseUrl, readCode) {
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

  const browser = await chromium.launch({
    executablePath: process.env.YUDISIUM_CHROMIUM_PATH,
    ignoreDefaultArgs: ["--hide-scrollbars"],
  });
  try {
    await verifyBrandedLoading(browser, origin);
    await verifyAuthSwitchLinks(browser, origin);
    await verifyStudent(browser, origin, databaseUrl, readCode);
    await verifyStaff(browser, origin, staff);
  } finally {
    await browser.close();
  }
}
