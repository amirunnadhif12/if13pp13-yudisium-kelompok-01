import { dictionary } from "@zxcvbn-ts/language-common";
import { HttpError } from "./http";

const blockedPasswords = new Set([...dictionary["passwords-common"], "password1!", "siyudisium", "siyudisium123", "siyudisium123!"]);

export function rejectBlockedPassword(password: string) {
  if (blockedPasswords.has(password.toLowerCase())) {
    throw new HttpError("VALIDATION_ERROR", [{
      field: "password",
      message: "Kata sandi ini terlalu umum. Pilih kata sandi lain.",
    }]);
  }
}
