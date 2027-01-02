import { and, eq } from "drizzle-orm";
import { APIError } from "better-auth/api";
import { uniqueConstraint, type Database } from "../db";
import { authAccounts, users } from "../db/schema";
import type { ResultEmailDelivery } from "../yudisium/result-email";
import type { AuthConfig } from "./config";
import { createAccountSettingsRoutes } from "./account-settings";
import { createAdminApplicationRoutes } from "./admin-applications";
import { createAdminDashboardRoute } from "./admin-dashboard";
import { createStudentApplicationRoutes } from "./student-applications";
import { createYudisiumPeriodRoutes } from "./yudisium-periods";
import { createYudisiumRequirementRoutes } from "./yudisium-requirements";
import { createVerifierApplicationRoutes } from "./verifier-applications";
import { createAdminUserRoutes } from "./admin-users";
import { createLocalUser, verifyLocalPassword } from "./credentials";
import type { SendPasswordReset, SendVerificationCode } from "./email-delivery";
import { createEmailVerificationChallenge } from "./email-verification";
import { createGoogleFlow } from "./google";
import type { GoogleProvider } from "./google-provider";
import { audit, endpoint, errorResponse, HttpError, ok, readInput, responseHeaders } from "./http";
import { createPasswordReset } from "./password-reset";
import { rejectBlockedPassword } from "./password-blocklist";
import { authUser } from "./policy";
import { completeStudentProfile } from "./profile";
import { limitRequest, reserveAuthEmail } from "./rate-limit";
import { requireSession } from "./require-session";
import { createSessionService } from "./session";
import { emailCodeInput, emptyInput, linkInput, requestPasswordResetInput, resetPasswordInput, signInInput, signUpInput, studentProfileInput } from "./validation";

type PasswordResetDelivery = { sender: SendPasswordReset; schedule: (task: () => Promise<void>) => void };

export function createAuthRoutes(db: Database, config: AuthConfig, provider?: GoogleProvider, sendCode?: SendVerificationCode, resetDelivery?: PasswordResetDelivery) {
  const auth = createSessionService(db, config, sendCode);
  const oauth = createGoogleFlow(db, config, auth, provider);
  const verification = createEmailVerificationChallenge(db, config);
  const passwordReset = createPasswordReset(db, config);
  const limit = (request: Request, action: string, identity?: string) =>
    limitRequest(db, config, request.headers, action, identity);

  return {
    requestPasswordReset: endpoint(async (request, id) => {
      const { email } = await readInput(request, config.origin, requestPasswordResetInput);
      if (!resetDelivery) throw new HttpError("SERVICE_UNAVAILABLE");
      await reserveAuthEmail(db, config, request.headers, "password-reset-request", email);
      resetDelivery.schedule(async () => {
        try {
          await passwordReset.request(email, resetDelivery.sender);
        } catch {
          audit("PASSWORD_RESET_DELIVERY_FAILED", id);
        }
      });
      return ok({ accepted: true }, 202);
    }),
    resetPassword: endpoint(async (request, id) => {
      const { token, password } = await readInput(request, config.origin, resetPasswordInput);
      await limit(request, "password-reset-complete", token);
      rejectBlockedPassword(password);
      const userId = await passwordReset.complete(token, password);
      audit("PASSWORD_RESET_COMPLETED", id, userId);
      return new Response(null, { status: 204, headers: responseHeaders() });
    }),
    signUp: endpoint(async (request, id) => {
      const { name, email, password } = await readInput(request, config.origin, signUpInput);
      await limit(request, "sign-up", email);
      rejectBlockedPassword(password);
      if (!sendCode) throw new HttpError("SERVICE_UNAVAILABLE");
      const passwordHash = await (await auth.password()).hash(password);
      let user;
      try {
        user = await createLocalUser(db, { name, email, passwordHash, role: "mahasiswa", verifierUnit: null, emailVerificationRequired: true });
      } catch (error) {
        if (uniqueConstraint(error) === "users_email_unique") throw new HttpError("EMAIL_ALREADY_REGISTERED");
        throw error;
      }
      audit("STUDENT_REGISTERED", id, user.id);
      const codeSent = await reserveAuthEmail(db, config, request.headers, "email-otp-resend", user.id)
        .then(() => auth.sendVerificationCode(user.email)).then(() => true, () => {
        audit("EMAIL_CODE_DELIVERY_FAILED", id);
        return false;
      });
      return ok({ nextAction: "verifyEmail", codeSent }, 201, await verification.start(user.id));
    }),
    signIn: endpoint(async (request, id) => {
      const input = await readInput(request, config.origin, signInInput);
      await limit(request, "sign-in", input.email);
      const [user] = await db.select({ id: users.id, emailVerified: users.emailVerified, frozen: users.frozen,
        emailVerificationRequired: users.emailVerificationRequired }).from(users).where(eq(users.email, input.email));
      if (!await verifyLocalPassword(db, auth, user?.id, input.password) || !user) throw new HttpError("INVALID_CREDENTIALS");
      if (user.frozen) throw new HttpError("ACCOUNT_FROZEN");
      if (user.emailVerificationRequired && !user.emailVerified) {
        return errorResponse(new HttpError("EMAIL_VERIFICATION_REQUIRED"), id, false, await verification.start(user.id));
      }
      const { headers, response } = await auth.issue(request.headers, user.id);
      audit("PASSWORD_SIGNED_IN", id, user.id);
      return ok(response, 200, headers);
    }),
    resendEmailCode: endpoint(async (request) => {
      await readInput(request, config.origin, emptyInput);
      const user = await verification.pendingUser(request.headers);
      if (!sendCode) throw new HttpError("SERVICE_UNAVAILABLE");
      const retryAfter = await reserveAuthEmail(db, config, request.headers, "email-otp-resend", user.id);
      await auth.sendVerificationCode(user.email);
      const response = ok({ codeSent: true });
      response.headers.set("Retry-After", String(retryAfter));
      return response;
    }),
    verifyEmail: endpoint(async (request, id) => {
      const { code } = await readInput(request, config.origin, emailCodeInput);
      const user = await verification.pendingUser(request.headers);
      await limit(request, "email-otp-verify", user.id);
      try {
        await auth.verifyEmailCode(user.email, code);
      } catch (error) {
        if (error instanceof APIError && ["INVALID_OTP", "OTP_EXPIRED", "TOO_MANY_ATTEMPTS"].includes(error.body?.code ?? "")) {
          throw new HttpError("INVALID_EMAIL_CODE");
        }
        throw error;
      }
      audit("EMAIL_VERIFIED", id, user.id);
      return ok({ email: user.email, nextAction: "signIn" }, 200, verification.clear());
    }),
    me: endpoint(async (request) => {
      const { principal } = await requireSession(auth, request.headers);
      return ok(principal);
    }),
    profile: endpoint(async (request, id) => {
      const input = await readInput(request, config.origin, studentProfileInput);
      const { principal } = await requireSession(auth, request.headers, "mahasiswa");
      await limit(request, "student-profile", principal.id);
      const user = await completeStudentProfile(db, principal.id, input);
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

export function createAuthMetaRoutes(db: Database, config: AuthConfig, resultDelivery?: ResultEmailDelivery) {
  const auth = createSessionService(db, config);
  return {
    ...createAccountSettingsRoutes(db, config, auth),
    ...createAdminUserRoutes(db, config, auth),
    ...createAdminApplicationRoutes(db, config, auth, resultDelivery),
    adminDashboard: createAdminDashboardRoute(db, auth),
    ...createYudisiumPeriodRoutes(db, config, auth),
    ...createYudisiumRequirementRoutes(db, config, auth),
    ...createVerifierApplicationRoutes(db, config, auth, resultDelivery),
    ...createStudentApplicationRoutes(db, config, auth),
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
  };
}

export type AuthMetaRoutes = ReturnType<typeof createAuthMetaRoutes>;
