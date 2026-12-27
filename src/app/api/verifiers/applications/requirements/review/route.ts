import { connection } from "next/server";
import { runAuthMetaRoute } from "@/server/auth/runtime";

export async function PUT(request: Request) {
  await connection();
  return runAuthMetaRoute("verifierRequirementReview", request, true);
}
