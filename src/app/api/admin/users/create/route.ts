import { runAuthMetaRoute } from "@/server/auth/runtime";

export function POST(request: Request) {
  return runAuthMetaRoute("createAdminAccount", request);
}
