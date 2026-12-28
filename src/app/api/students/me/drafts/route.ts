import { runAuthMetaRoute } from "@/server/auth/runtime";

export async function PUT(request: Request) {
  return runAuthMetaRoute("saveStudentDraft", request);
}
