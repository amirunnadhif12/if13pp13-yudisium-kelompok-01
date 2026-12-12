import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { sql } from "drizzle-orm";
import type { Database } from "../db";
import { authVerifications } from "../db/schema";
import type { AuthConfig } from "./config";
import { HttpError } from "./http";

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
