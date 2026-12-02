import { connection } from "next/server";
import { runAuthRoute } from "@/server/auth/runtime";

export async function GET(request: Request) {
  await connection();
  return runAuthRoute("me", request);
}
