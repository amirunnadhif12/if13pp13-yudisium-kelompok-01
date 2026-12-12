import { z } from "zod";
import { newPasswordError, passwordLength, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../../lib/password-rules";
import { studentNimFormatError, STUDENT_NIM_LENGTH, STUDENT_NIM_PATTERN } from "../../lib/student-nim";

function characters(min: number, max: number, options: { trim?: boolean; databaseText?: boolean } = {}) {
  const string = options.trim ? z.string().trim() : z.string();
  return string.refine((value) => {
    const count = passwordLength(value);
    return value.isWellFormed() && count >= min && count <= max && (!options.databaseText || !value.includes("\u0000"));
  }).meta({ minLength: min, maxLength: max });
}

const databaseText = { trim: true, databaseText: true };
export const nameInput = characters(1, 120, databaseText).describe("Nama tampilan setelah spasi tepi dipangkas.");
export const emailInput = z.string().trim().toLowerCase().max(254).pipe(z.email()).meta({ format: "email", minLength: 3, maxLength: 254 });
export const newPassword = z.string().superRefine((value, ctx) => {
  const message = newPasswordError(value);
  if (message) ctx.addIssue({ code: "custom", message });
}).describe("Spasi biasa hanya boleh di tengah. Simbol diperbolehkan. Emoji ditolak. Kata sandi dipakai persis seperti dikirim.")
  .meta({ minLength: PASSWORD_MIN_LENGTH, maxLength: PASSWORD_MAX_LENGTH, writeOnly: true });
const password = characters(1, PASSWORD_MAX_LENGTH).meta({ writeOnly: true });
export const signUpInput = z.strictObject({ name: nameInput, email: emailInput, password: newPassword });
export const signInInput = z.strictObject({ email: emailInput, password });
export const linkInput = z.strictObject({ password });
export const emptyInput = z.strictObject({});
export const emailCodeInput = z.strictObject({ code: z.string().regex(/^[0-9]{6}$/) });
export const requestPasswordResetInput = z.strictObject({ email: emailInput });
export const resetPasswordInput = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/).meta({ writeOnly: true }),
  password: newPassword,
});
export const studentProfileInput = z.strictObject({
  name: nameInput,
  nim: z.string().superRefine((value, ctx) => {
    const message = studentNimFormatError(value);
    if (message) ctx.addIssue({ code: "custom", message });
  }).describe("NIM UISI 10 digit. Digit keenam bernilai 1 dan tiga digit pertama harus sesuai dengan Program Studi.")
    .meta({ minLength: STUDENT_NIM_LENGTH, maxLength: STUDENT_NIM_LENGTH, pattern: STUDENT_NIM_PATTERN.source }),
  studyProgramCode: characters(1, 64, databaseText).describe("Kode dari katalog Program Studi yang diizinkan, peka huruf besar/kecil."),
});
