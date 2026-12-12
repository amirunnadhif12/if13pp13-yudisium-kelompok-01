import { runAuthRoute } from "@/server/auth/runtime";

export async function POST(request: Request) {
  return runAuthRoute("resendEmailCode", request);
}
