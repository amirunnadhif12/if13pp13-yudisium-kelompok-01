import { connection } from "next/server";
import { runAuthMetaRoute } from "@/server/auth/runtime";

export async function GET(request: Request) {
  await connection();
  return runAuthMetaRoute("accountSettings", request);
}

export async function PATCH(request: Request) {
  return runAuthMetaRoute("updateAccountContact", request);
}
