import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

// Valid-format placeholder hash used when an email is not found,
// so sign-in takes roughly the same time whether the account exists or not.
const DUMMY_PASSWORD_HASH = `scrypt$${"00".repeat(SALT_BYTES)}$${"00".repeat(KEY_LENGTH)}`;

function deriveKey(password: string, saltHex: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      saltHex,
      KEY_LENGTH,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      }
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const saltHex = randomBytes(SALT_BYTES).toString("hex");
  const derived = await deriveKey(password, saltHex);
  return `scrypt$${saltHex}$${derived.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  const candidate = storedHash ?? DUMMY_PASSWORD_HASH;
  const parts = candidate.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }

  const [, saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) {
    return false;
  }

  const expected = Buffer.from(hashHex, "hex");
  if (expected.length !== KEY_LENGTH) {
    return false;
  }

  const actual = await deriveKey(password, saltHex);
  if (!storedHash) {
    return false;
  }

  return timingSafeEqual(actual, expected);
}
