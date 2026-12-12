import { connection } from "next/server";
import { runAuthMetaRoute } from "@/server/auth/runtime";

export async function GET(request: Request) {
  await connection();
  return runAuthMetaRoute("adminUsers", request);
}

export async function PATCH(request: Request) {
  return runAuthMetaRoute("changeVerifierAssignment", request);
}

export async function POST(request: Request) {
  return runAuthMetaRoute("manageAdminAccount", request);
}
