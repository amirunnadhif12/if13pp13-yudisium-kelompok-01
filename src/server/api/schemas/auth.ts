import { z } from "@hono/zod-openapi";
import { errors } from "../../auth/http";
import { verifierUnits } from "../../auth/policy";

const identity = {
  id: z.string().min(1),
  name: z.string().min(1).max(120),
  email: z.email().max(254),
};

export const currentUser = z.union([
  z.strictObject({
    ...identity, role: z.literal("mahasiswa"), verifierUnit: z.null(),
    profileComplete: z.literal(false), nextPath: z.literal("/onboarding"),
  }),
  z.strictObject({
    ...identity, role: z.literal("mahasiswa"), verifierUnit: z.null(),
    profileComplete: z.literal(true), nextPath: z.literal("/dashboard/mahasiswa"),
  }),
  ...verifierUnits.map((unit) => z.strictObject({
    ...identity, role: z.literal("verifikator"), verifierUnit: z.literal(unit),
    profileComplete: z.null(), nextPath: z.literal(`/dashboard/verifikator/${unit}`),
  })),
  z.strictObject({
    ...identity, role: z.literal("admin"), verifierUnit: z.null(),
    profileComplete: z.null(), nextPath: z.literal("/dashboard/admin"),
  }),
]).openapi("CurrentUser");

export const signUpResult = z.strictObject({
  nextAction: z.literal("verifyEmail"),
  codeSent: z.boolean(),
}).openapi("SignUpResult");

export const authorizationStart = z.strictObject({
  authorizationUrl: z.url().openapi({ description: "Arahkan browser ke URL Google ini untuk memulai OAuth." }),
}).openapi("AuthorizationStart");

const errorDetails = {
  message: z.string(),
  requestId: z.string().min(1),
  fields: z.array(z.strictObject({ field: z.string(), message: z.string() })).optional(),
};

type ErrorCode = keyof typeof errors;

export function errorBody(first: ErrorCode, ...other: ErrorCode[]) {
  return z.strictObject({
    error: z.strictObject({
      code: z.literal([first, ...other]),
      ...errorDetails,
    }),
  });
}

export const callbackQuery = z.object({
  state: z.string().min(1).max(4096).describe("State dari URL otorisasi. Wajib cocok dengan transaksi dan cookie browser."),
  code: z.string().min(1).max(4096).optional(),
  error: z.string().min(1).max(128).optional(),
  error_description: z.string().optional().describe("Detail dari provider untuk callback, bukan pesan publik aplikasi."),
});
