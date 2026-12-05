import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { provisionStaff, ProvisioningError } from "../src/server/auth/provision";
import { connectDatabase } from "../src/server/db";

async function main() {
  const requestId = randomUUID();
  const url = process.env.DATABASE_URL;
  const file = process.env.AUTH_STAFF_SECRET_FILE;
  if (!url || !file) throw new Error("Provisioning needs DATABASE_URL and AUTH_STAFF_SECRET_FILE");
  const input: unknown = JSON.parse(await readFile(file, "utf8"));
  const { db, close } = connectDatabase(url);
  try {
    const result = await provisionStaff(db, input);
    console.info(JSON.stringify({ event: "STAFF_PROVISIONED", requestId, ...result }));
  } finally { await close(); }
}

main().catch((error: unknown) => {
  console.error(error instanceof ProvisioningError ? error.code : "STAFF_PROVISIONING_FAILED");
  process.exitCode = 1;
});
