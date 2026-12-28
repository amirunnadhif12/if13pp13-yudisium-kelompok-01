import { runAuthMetaRoute } from "@/server/auth/runtime";

export async function POST(request: Request) {
  return runAuthMetaRoute("changeAccountPassword", request);
}
