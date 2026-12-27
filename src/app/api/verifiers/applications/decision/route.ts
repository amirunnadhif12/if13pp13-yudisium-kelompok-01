import { connection } from "next/server";
import { runAuthMetaRoute } from "@/server/auth/runtime";

export async function POST(request: Request) {
  await connection();
  return runAuthMetaRoute("verifierApplicationDecision", request, true);
}
