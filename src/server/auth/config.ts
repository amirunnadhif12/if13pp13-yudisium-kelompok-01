export type AuthConfig = {
  origin: string;
  secret: string;
  secureCookies: boolean;
  studyProgramCodes: ReadonlySet<string>;
  clientIpHeader?: string;
  google?: { clientId: string; clientSecret: string };
};

export function readAuthConfig(env: NodeJS.ProcessEnv): AuthConfig {
  const origin = env.AUTH_ORIGIN ?? "";
  const url = new URL(origin);
  const secureCookies = url.protocol === "https:";
  if (url.origin !== origin || (!secureCookies && (url.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) {
    throw new Error("AUTH_ORIGIN must be an HTTPS origin or HTTP loopback");
  }
  const secret = env.AUTH_SECRET ?? "";
  if (Buffer.byteLength(secret) < 32) throw new Error("AUTH_SECRET is required (32 bytes or more)");
  const clientIpHeader = env.AUTH_CLIENT_IP_HEADER?.toLowerCase();
  if (clientIpHeader && !/^[a-z0-9-]+$/.test(clientIpHeader)) throw new Error("Invalid AUTH_CLIENT_IP_HEADER");
  const loadGoogle = Boolean(env.GOOGLE_CLIENT_ID || env.GOOGLE_CLIENT_SECRET);
  if (loadGoogle && (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET)) throw new Error("Google credentials must be configured together");
  return {
    origin,
    secret,
    secureCookies,
    studyProgramCodes: new Set(env.STUDY_PROGRAM_CODES?.split(",").map((code) => code.trim()).filter(Boolean) ?? []),
    clientIpHeader,
    google: loadGoogle ? { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET! } : undefined,
  };
}
