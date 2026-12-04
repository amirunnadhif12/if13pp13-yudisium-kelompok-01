import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import { uniqueConstraint, type Database } from "../db";
import { users } from "../db/schema";
import { HttpError } from "./http";
import type { studentProfileInput } from "./validation";

export async function completeStudentProfile(
  db: Database, userId: string, input: z.infer<typeof studentProfileInput>, programs: ReadonlySet<string>,
) {
  try {
    return await db.transaction(async (tx) => {
      const [current] = await tx.select().from(users).where(and(eq(users.id, userId), eq(users.role, "mahasiswa"))).for("update");
      if (!current) throw new HttpError("FORBIDDEN");
      if (current.nim !== null) {
        if (current.name === input.name && current.nim === input.nim && current.studyProgramCode === input.studyProgramCode) return current;
        throw new HttpError("PROFILE_ALREADY_COMPLETED");
      }
      if (!programs.size) throw new HttpError("SERVICE_UNAVAILABLE");
      if (!programs.has(input.studyProgramCode)) {
        throw new HttpError("VALIDATION_ERROR", [{ field: "studyProgramCode", message: "Program Studi tidak terdaftar." }]);
      }
      const [updated] = await tx.update(users).set({ ...input, updatedAt: new Date() }).where(eq(users.id, userId)).returning();
      return updated;
    });
  } catch (error) {
    if (uniqueConstraint(error) === "users_nim_unique") throw new HttpError("NIM_ALREADY_USED");
    throw error;
  }
}
