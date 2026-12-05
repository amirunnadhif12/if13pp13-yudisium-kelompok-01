import { HttpError } from "./http";
import { authUser, type Role } from "./policy";
import type { SessionService } from "./session";

export async function requireSession(auth: SessionService, headers: Headers, role?: Role) {
  const current = await auth.current(headers);
  if (!current) throw new HttpError("UNAUTHENTICATED");
  const principal = authUser(current.user);
  if (role && principal.role !== role) throw new HttpError("FORBIDDEN");
  return { session: current.session, principal };
}
