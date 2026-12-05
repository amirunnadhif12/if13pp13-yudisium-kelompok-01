import { z } from "zod";

function characters(min: number, max: number, options: { trim?: boolean; databaseText?: boolean } = {}) {
  const string = options.trim ? z.string().trim() : z.string();
  return string.refine((value) => {
    const count = [...value].length;
    return value.isWellFormed() && count >= min && count <= max && (!options.databaseText || !value.includes("\u0000"));
  }).meta({ minLength: min, maxLength: max });
}

const databaseText = { trim: true, databaseText: true };
export const nameInput = characters(1, 120, databaseText).describe("Nama tampilan setelah spasi tepi dipangkas.");
export const emailInput = z.string().trim().toLowerCase().max(254).pipe(z.email()).meta({ format: "email", minLength: 3, maxLength: 254 });
export const newPassword = characters(8, 128)
  .refine((value) => /\S/.test(value), { message: "Kata sandi tidak boleh hanya berisi spasi." })
  .meta({ writeOnly: true });
const password = characters(1, 128).meta({ writeOnly: true });
export const signUpInput = z.strictObject({ name: nameInput, email: emailInput, password: newPassword });
export const signInInput = z.strictObject({ email: emailInput, password });
export const linkInput = z.strictObject({ password });
export const emptyInput = z.strictObject({});
export const studentProfileInput = z.strictObject({
  name: nameInput,
  nim: characters(1, 64, databaseText).describe("Teks NIM. Pertahankan nol di depan."),
  studyProgramCode: characters(1, 64, databaseText).describe("Kode dari katalog Program Studi yang diizinkan, peka huruf besar/kecil."),
});
