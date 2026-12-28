import { connection } from "next/server";
import { runAuthMetaRoute } from "@/server/auth/runtime";

export async function GET(request: Request) {
  await connection();
  return runAuthMetaRoute("accountAvatar", request);
}

export async function PUT(request: Request) {
  return runAuthMetaRoute("uploadAccountAvatar", request);
}

export async function DELETE(request: Request) {
  return runAuthMetaRoute("deleteAccountAvatar", request);
}
