import { connection } from "next/server";
import { runAuthMetaRoute } from "@/server/auth/runtime";

export async function GET(request: Request) {
  await connection();
  return runAuthMetaRoute("studentDraft", request);
}

export async function DELETE(request: Request) {
  return runAuthMetaRoute("deleteStudentDraft", request);
}
