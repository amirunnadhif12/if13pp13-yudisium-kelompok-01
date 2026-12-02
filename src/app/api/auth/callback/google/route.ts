import { connection } from "next/server";
import { runAuthRoute } from "@/server/auth/runtime";

export async function GET(request: Request) {
  await connection();
  return runAuthRoute("googleCallback", request);
}

// Next.js would otherwise derive HEAD from GET and consume OAuth state.
export function HEAD() {
  return new Response(null, {
    status: 405, headers: { Allow: "GET", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
