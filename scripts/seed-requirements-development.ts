import { connectDatabase } from "../src/server/db";
import { insertRequirementExamples } from "../tests/backend/yudisium-requirement-fixture";

async function main() {
  const connection = process.env.DATABASE_URL;
  const ref = process.argv.find((argument) => argument.startsWith("--project-ref="))?.slice("--project-ref=".length);
  if (process.env.NODE_ENV === "production" || !connection || !ref || !/^[a-z0-9]{20}$/.test(ref)
    || !process.argv.includes("--apply-shared-development")) {
    throw new Error("Persetujuan seeding development dan project ref diperlukan.");
  }
  const target = new URL(connection);
  const matchesProject = target.hostname === `db.${ref}.supabase.co`
    || (target.hostname.endsWith(".pooler.supabase.com") && target.username === `postgres.${ref}`);
  if (!["postgres:", "postgresql:"].includes(target.protocol) || !matchesProject) {
    throw new Error("Target database tidak cocok dengan proyek Supabase development.");
  }

  const { db, close } = connectDatabase(connection);
  try {
    const inserted = await insertRequirementExamples(db);
    console.log(JSON.stringify({
      periodsInserted: inserted.length,
      requirementsInserted: inserted.flatMap(({ requirements }) => Object.values(requirements).flat()).length,
    }));
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
  console.error("REQUIREMENTS_SEED_FAILED", code ?? "");
  process.exitCode = 1;
});
