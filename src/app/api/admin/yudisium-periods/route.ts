import { connection } from "next/server";
import { runAuthMetaRoute } from "@/server/auth/runtime";

export async function GET(request: Request) {
  await connection();
  return runAuthMetaRoute("adminYudisiumPeriods", request);
}

export async function POST(request: Request) {
  return runAuthMetaRoute("createYudisiumPeriod", request);
}

export async function PATCH(request: Request) {
  return runAuthMetaRoute("setYudisiumPeriodStatus", request);
}
