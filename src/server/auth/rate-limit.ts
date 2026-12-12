import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { eq, sql } from "drizzle-orm";
import type { Database } from "../db";
import { authVerifications } from "../db/schema";
import type { AuthConfig } from "./config";
import { HttpError } from "./http";

const mailAttemptLimit = 5;
const mailLockSeconds = 8 * 60 * 60;
const mailCooldowns = { "password-reset-request": 300, "email-otp-resend": 120 };

export async function reserveAuthEmail(db: Database, config: AuthConfig, headers: Headers, purpose: keyof typeof mailCooldowns, identity: string) {
  await limitRequest(db, config, headers, purpose);
  const cooldown = mailCooldowns[purpose];
  const digest = createHmac("sha256", config.secret)
    .update(JSON.stringify(["cooldown", purpose, identity])).digest("hex");
  const id = "cooldown:" + digest;
  const now = sql`statement_timestamp()`;
  const expiresAt = sql`${now} + ${mailLockSeconds} * interval '1 second'`;
  const expired = sql`${authVerifications.expiresAt} <= ${now}`;
  const cadence = sql`${authVerifications.updatedAt} + ${cooldown} * interval '1 second'`;
  const attempts = sql<number>`${authVerifications.value}::int`;
  const [reserved] = await db.insert(authVerifications).values({
    id, identifier: "cooldown:" + purpose, value: "1", expiresAt, updatedAt: now,
  }).onConflictDoUpdate({
    target: authVerifications.id,
    set: { expiresAt, updatedAt: now, value: sql`(case when ${expired} then 1 else ${attempts} + 1 end)::text` },
    setWhere: sql`${expired} or (${attempts} < ${mailAttemptLimit} and ${cadence} <= ${now})`,
  }).returning({ count: attempts });
  if (reserved) return reserved.count >= mailAttemptLimit ? mailLockSeconds : cooldown;

  const [record] = await db.select({
    retryAfter: sql<number>`greatest(1, ceil(extract(epoch from
      (case when ${attempts} >= ${mailAttemptLimit} then ${authVerifications.expiresAt} else ${cadence} end) - ${now}
    )))::int`,
  }).from(authVerifications).where(eq(authVerifications.id, id));
  throw new HttpError("RATE_LIMITED", undefined, record?.retryAfter ?? 1);
}

export async function limitRequest(db: Database, config: AuthConfig, headers: Headers, purpose: string, identity?: string, identityMax = 10) {
  const address = config.clientIpHeader && headers.get(config.clientIpHeader)?.trim();
  const source = address && isIP(address) ? address : null;
  const rules: Array<{ key: string; max: number; seconds: number }> = [
    { key: "global", max: 300, seconds: 60 },
  ];
  if (source) rules.push({ key: "source:" + source, max: 30, seconds: 60 });
  if (identity) rules.push({ key: "identity:" + identity, max: identityMax, seconds: 300 });
  const now = Math.floor(Date.now() / 1000);
  for (const { key, max, seconds } of rules) {
    const window = Math.floor(now / seconds);
    const digest = createHmac("sha256", config.secret).update(JSON.stringify([purpose, key, window])).digest("hex");
    const end = (window + 1) * seconds;
    const [record] = await db.insert(authVerifications).values({
      id: "rate:" + digest, identifier: "rate:" + purpose, value: "1", expiresAt: new Date(end * 1000),
    }).onConflictDoUpdate({
      target: authVerifications.id,
      set: { value: sql`(least(${authVerifications.value}::int, ${max}) + 1)::text`, updatedAt: new Date() },
    }).returning({ value: authVerifications.value });
    if (Number(record.value) > max) throw new HttpError("RATE_LIMITED", undefined, Math.max(1, end - now));
  }
}
