import { and, eq } from "drizzle-orm";
import { uniqueConstraint, type Database } from "../db";
import { authAccounts, users } from "../db/schema";
import type { AuthConfig } from "./config";
import { createLocalUser, verifyLocalPassword } from "./credentials";
import { createGoogleFlow } from "./google";
import type { GoogleProvider } from "./google-provider";
import { audit, endpoint, HttpError, ok, readInput, responseHeaders } from "./http";
import { authUser } from "./policy";
import { completeStudentProfile } from "./profile";
import { limitRequest } from "./rate-limit";
import { requireSession } from "./require-session";
import { createSessionService } from "./session";
import { emptyInput, linkInput, signInInput, signUpInput, studentProfileInput } from "./validation";

export function createAuthRoutes(db: Database, config: AuthConfig, provider?: GoogleProvider) {
  const auth = createSessionService(db, config);
  const oauth = createGoogleFlow(db, config, auth, provider);
  const limit = (request: Request, action: string, identity?: string) =>
    limitRequest(db, config, request.headers, action, identity);

  return {
    signUp: endpoint(async (request, id) => {
      const { name, email, password } = await readInput(request, config.origin, signUpInput);
      await limit(request, "sign-up", email);
      const passwordHash = await (await auth.password()).hash(password);
      try {
        const user = await createLocalUser(db, { name, email, passwordHash, role: "mahasiswa", verifierUnit: null });
        audit("STUDENT_REGISTERED", id, user.id);
      } catch (error) {
        if (uniqueConstraint(error) === "users_email_unique") throw new HttpError("EMAIL_ALREADY_REGISTERED");
        throw error;
      }
      return ok({ nextAction: "signIn" }, 201);
    }),
    signIn: endpoint(async (request, id) => {
      const input = await readInput(request, config.origin, signInInput);
      await limit(request, "sign-in", input.email);
      const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email));
      if (!await verifyLocalPassword(db, auth, user?.id, input.password) || !user) throw new HttpError("INVALID_CREDENTIALS");
      const { headers, response } = await auth.issue(request.headers, user.id);
      audit("PASSWORD_SIGNED_IN", id, user.id);
      return ok(response, 200, headers);
    }),
    me: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers);
      return ok(principal);
    }),
    profile: endpoint(async (request, id) => {
      const input = await readInput(request, config.origin, studentProfileInput);
      const { principal } = await requireSession(auth, request.headers, "mahasiswa");
      await limit(request, "student-profile", principal.id);
      const user = await completeStudentProfile(db, principal.id, input, config.studyProgramCodes);
      audit("STUDENT_PROFILE_SAVED", id, principal.id);
      return ok(authUser(user));
    }),
    logout: endpoint(async (request, id) => {
      await readInput(request, config.origin, emptyInput);
      // A caller with no session does not need a DB lookup for the idempotent 204.
      const { headers } = await auth.revoke(request.headers);
      audit("SESSION_SIGNED_OUT", id);
      return new Response(null, { status: 204, headers: responseHeaders(headers) });
    }),
    googleAuthorize: endpoint(async (request) => {
      await readInput(request, config.origin, emptyInput);
      await limit(request, "google-authorize");
      return oauth.start(null);
    }),
    googleLink: endpoint(async (request) => {
      const { password } = await readInput(request, config.origin, linkInput);
      const { principal, session } = await requireSession(auth, request.headers);
      await limit(request, "google-link", principal.id);
      if (!await verifyLocalPassword(db, auth, principal.id, password)) throw new HttpError("REAUTHENTICATION_FAILED");
      const [alreadyLinked] = await db.select({ id: authAccounts.id }).from(authAccounts)
        .where(and(eq(authAccounts.userId, principal.id), eq(authAccounts.providerId, "google")));
      if (alreadyLinked) throw new HttpError("GOOGLE_ACCOUNT_CONFLICT");
      return oauth.start({ userId: principal.id, sessionId: session.id });
    }),
    googleCallback: endpoint(async (request, id) => {
      await limit(request, "google-callback");
      return oauth.callback(request, id);
    }, true),
  };
}

export type AuthRoutes = ReturnType<typeof createAuthRoutes>;

export function createAuthMetaRoutes(db: Database, config: AuthConfig) {
  const auth = createSessionService(db, config);
  return {
    googleLinkStatus: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers);
      const accounts = await db
        .select({
          providerId: authAccounts.providerId,
          password: authAccounts.password,
        })
        .from(authAccounts)
        .where(eq(authAccounts.userId, principal.id));
      const hasLocalPassword = accounts.some(
        (account) => account.providerId === "credential" && Boolean(account.password)
      );
      const googleLinked = accounts.some(
        (account) => account.providerId === "google"
      );
      return ok({
        canLinkGoogle: hasLocalPassword && !googleLinked,
        hasLocalPassword,
        googleLinked,
      });
    }),
    studyPrograms: endpoint(async () => {
      return ok({ codes: [...config.studyProgramCodes] });
    }),
  };
}

export type AuthMetaRoutes = ReturnType<typeof createAuthMetaRoutes>;
