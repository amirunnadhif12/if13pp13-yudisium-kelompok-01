import { connection } from "next/server";
import { studyProgramCodes } from "@/lib/study-programs";
import { ok } from "@/server/auth/http";

export async function GET() {
  await connection();
  return ok({ codes: studyProgramCodes });
}
