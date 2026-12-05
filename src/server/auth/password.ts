import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const version = "scrypt-v1";
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, options, (error, result) => error ? reject(error) : resolve(result));
  });
}

// Keep the original password bytes. Better Auth's default KDF normalizes Unicode.
export const passwordPolicy = {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16);
    const digest = await derive(password, salt);
    return [version, salt.toString("hex"), digest.toString("hex")].join(":");
  },
  async verify({ hash, password }: { hash: string; password: string }): Promise<boolean> {
    const [storedVersion, salt, digest, extra] = hash.split(":");
    if (storedVersion !== version || extra !== undefined || !/^[0-9a-f]{32}$/.test(salt) || !/^[0-9a-f]{64}$/.test(digest)) return false;
    const candidate = await derive(password, Buffer.from(salt, "hex"));
    return timingSafeEqual(candidate, Buffer.from(digest, "hex"));
  },
};

// Run the same KDF for missing users and users without a local credential.
export const dummyHash = [version, "0".repeat(32), "0".repeat(64)].join(":");
