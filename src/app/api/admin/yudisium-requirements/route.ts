import { connection } from "next/server";
import { runAuthMetaRoute } from "@/server/auth/runtime";

export async function GET(request: Request) {
  await connection();
  return runAuthMetaRoute("adminYudisiumRequirements", request);
}

export async function PUT(request: Request) {
  return runAuthMetaRoute("saveYudisiumRequirements", request);
}
