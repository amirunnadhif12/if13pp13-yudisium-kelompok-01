import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { z } from "zod";
import { emailInput, nameInput } from "./validation";

export type GoogleProvider = {
  clientId: string;
  exchange(code: string, verifier: string, redirectUri: string): Promise<string>;
  verify(token: string, nonce: string): Promise<GoogleIdentity>;
};

export type GoogleIdentity = {
  subject: string; email: string; emailVerified: boolean; name: string;
};

const oauthErrors = z.enum([
  "access_denied", "invalid_client", "invalid_grant", "invalid_request", "invalid_scope", "server_error",
  "temporarily_unavailable", "unauthorized_client", "unsupported_grant_type", "unsupported_response_type",
]);
const jwtClaims = z.enum(["iss", "aud", "exp", "iat", "nbf", "nonce", "sub", "email", "email_verified"]);
const subjectSchema = z.string().min(1).max(255).regex(/^[!-~]+$/);
const tokenResponse = z.object({ id_token: z.string().min(1) });
const issuedAtToleranceSeconds = 3;
const maxTokenAgeSeconds = 60 * 60;

export function googleErrorReason(value: unknown) {
  return oauthErrors.safeParse(value).data ?? "unknown_provider_error";
}

class TokenExchangeError extends Error {
  constructor(readonly reason: string, readonly status?: number) { super("Google token exchange failed"); }
}

class TokenClaimError extends Error {
  constructor(readonly reason: string) { super("Invalid Google token claim"); }
}

export function exchangeFailure(error: unknown) {
  if (!(error instanceof TokenExchangeError)) return { reason: "unexpected_error" };
  const { reason, status } = error;
  return { reason, ...(status === undefined ? {} : { status }) };
}

export function verificationFailure(error: unknown) {
  if (error instanceof TokenClaimError) return error.reason;
  if (error instanceof errors.JWTExpired) return "token_expired";
  if (error instanceof errors.JWTClaimValidationFailed) {
    const claim = jwtClaims.safeParse(error.claim).data;
    return claim ? `invalid_claim_${claim}` : "invalid_claim";
  }
  if (error instanceof errors.JWKSTimeout) return "jwks_timeout";
  if (error instanceof errors.JWKSNoMatchingKey) return "jwks_no_matching_key";
  if (error instanceof errors.JWSSignatureVerificationFailed) return "signature_verification_failed";
  if (error instanceof errors.JOSEError) return "jwt_verification_failed";
  return "unexpected_error";
}

export function makeGoogleVerifier(clientId: string, keys: JWTVerifyGetKey) {
  return async (token: string, nonce: string): Promise<GoogleIdentity> => {
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ["RS256"],
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: clientId,
      requiredClaims: ["sub", "exp", "iat", "nonce", "email", "email_verified"],
    });
    // Apply clock skew only to future issued-at values. JOSE enforces exp and nbf strictly.
    const { iat } = payload;
    if (typeof iat !== "number" || !Number.isFinite(iat)) throw new TokenClaimError("invalid_claim_iat");
    const age = Math.floor(Date.now() / 1000) - iat;
    if (age < -issuedAtToleranceSeconds) throw new TokenClaimError("iat_in_future");
    if (age > maxTokenAgeSeconds) throw new TokenClaimError("iat_too_old");
    if (payload.nonce !== nonce) throw new TokenClaimError("nonce_mismatch");
    if ((payload.azp !== undefined && payload.azp !== clientId)
      || (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== clientId)) {
      throw new TokenClaimError("invalid_claim_azp");
    }
    const subject = subjectSchema.safeParse(payload.sub);
    const email = emailInput.safeParse(payload.email);
    if (!subject.success) throw new TokenClaimError("invalid_claim_sub");
    if (!email.success) throw new TokenClaimError("invalid_claim_email");
    if (typeof payload.email_verified !== "boolean") throw new TokenClaimError("invalid_claim_email_verified");
    return {
      subject: subject.data,
      email: email.data,
      emailVerified: payload.email_verified,
      name: nameInput.safeParse(payload.name).data ?? "Mahasiswa",
    };
  };
}

export function createGoogleProvider(config: { clientId: string; clientSecret: string }): GoogleProvider {
  const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"), { timeoutDuration: 5_000 });
  return {
    clientId: config.clientId,
    verify: makeGoogleVerifier(config.clientId, keys),
    async exchange(code, verifier, redirectUri) {
      const signal = AbortSignal.timeout(5_000);
      let response: Response;
      try {
        response = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST", redirect: "error", signal, cache: "no-store",
          body: new URLSearchParams({
            code, code_verifier: verifier, redirect_uri: redirectUri,
            grant_type: "authorization_code", client_id: config.clientId, client_secret: config.clientSecret,
          }),
        });
      } catch {
        throw new TokenExchangeError(signal.aborted ? "request_timeout" : "request_failed");
      }
      const body: unknown = await response.json().catch(() => undefined);
      if (signal.aborted && body === undefined) throw new TokenExchangeError("request_timeout", response.status);
      if (!response.ok) {
        const rejected = z.object({ error: z.unknown() }).safeParse(body);
        throw new TokenExchangeError(googleErrorReason(rejected.data?.error), response.status);
      }
      const token = tokenResponse.safeParse(body);
      if (!token.success) throw new TokenExchangeError("invalid_token_response", response.status);
      return token.data.id_token;
    },
  };
}
