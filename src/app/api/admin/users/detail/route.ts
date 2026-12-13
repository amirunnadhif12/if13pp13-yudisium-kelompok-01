import { connection } from "next/server";
import { runAuthMetaRoute } from "@/server/auth/runtime";

export async function GET(request: Request) {
  const started = process.env.NODE_ENV === "development" ? performance.now() : undefined;
  await connection();
  const response = await runAuthMetaRoute("adminUserDetail", request);
  if (started !== undefined) response.headers.append("Server-Timing", `route;dur=${(performance.now() - started).toFixed(2)}`);
  return response;
}
