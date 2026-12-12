import { runAuthRoute } from "@/server/auth/runtime";

export function POST(request: Request) {
  return runAuthRoute("requestPasswordReset", request);
}
