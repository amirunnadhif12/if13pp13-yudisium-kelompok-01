import { runAuthRoute } from "@/server/auth/runtime";

export async function PUT(request: Request) {
  return runAuthRoute("profile", request);
}
