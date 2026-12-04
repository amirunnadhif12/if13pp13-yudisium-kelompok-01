import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { uniqueConstraint, type Database } from "../db";
import { authAccounts, users } from "../db/schema";
import { passwordPolicy } from "./password";
import { verifierUnits } from "./policy";
import { emailInput, nameInput } from "./validation";

const password = z.string().regex(/^[A-Za-z0-9_-]{43}$/).refine((value) => new Set(value).size >= 12);
const base = { name: nameInput, email: emailInput, password };
const staffMember = z.discriminatedUnion("role", [
  z.strictObject({ ...base, role: z.literal("admin"), verifierUnit: z.null() }),
  z.strictObject({ ...base, role: z.literal("verifikator"), verifierUnit: z.enum(verifierUnits) }),
]);
const staffBatch = z.array(staffMember).length(7).refine((staff) =>
  staff.filter((member) => member.role === "admin").length === 1
  && verifierUnits.every((unit) => staff.filter((member) => member.verifierUnit === unit).length === 1)
  && new Set(staff.map((member) => member.email)).size === 7
  && new Set(staff.map((member) => member.password)).size === 7,
);

export class ProvisioningError extends Error {
  constructor(readonly code: "INVALID_STAFF_BATCH" | "EXISTING_ACCOUNT_CONFLICT") { super(code); }
}

export async function provisionStaff(db: Database, input: unknown) {
  const parsed = staffBatch.safeParse(input);
  if (!parsed.success) throw new ProvisioningError("INVALID_STAFF_BATCH");
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('yudisium:staff-provisioning'))`);
      let created = 0;
      for (const member of parsed.data) {
        const [existing] = await tx.select().from(users).where(eq(users.email, member.email));
        if (existing) {
          const [credential] = await tx.select({ id: authAccounts.id }).from(authAccounts)
            .where(and(eq(authAccounts.userId, existing.id), eq(authAccounts.providerId, "credential")));
          if (!credential || existing.role !== member.role || existing.verifierUnit !== member.verifierUnit) {
            throw new ProvisioningError("EXISTING_ACCOUNT_CONFLICT");
          }
          continue;
        }
        const id = randomUUID();
        await tx.insert(users).values({
          id, name: member.name, email: member.email, role: member.role, verifierUnit: member.verifierUnit,
        });
        await tx.insert(authAccounts).values({
          id: randomUUID(), accountId: id, userId: id, providerId: "credential",
          password: await passwordPolicy.hash(member.password),
        });
        created++;
      }
      return { created, unchanged: 7 - created };
    });
  } catch (error) {
    if (uniqueConstraint(error)) throw new ProvisioningError("EXISTING_ACCOUNT_CONFLICT");
    throw error;
  }
}
