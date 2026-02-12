import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

import { getEnv } from "./env";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;

/**
 * Get the encryption key from environment.
 * Must be a 32-byte (256-bit) hex-encoded string (64 characters).
 */
function getEncryptionKey(): Buffer {
  const env = getEnv();
  const keyHex = env.FAB_ENCRYPTION_KEY;

  if (!keyHex) {
    throw new Error("FAB_ENCRYPTION_KEY is required for credential encryption");
  }

  if (keyHex.length !== 64) {
    throw new Error(
      "FAB_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)",
    );
  }

  return Buffer.from(keyHex, "hex");
}

/**
 * Encrypt a plaintext string.
 * Returns a base64 string containing: IV + ciphertext + authTag
 */
export function encrypt(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  // Combine IV + ciphertext + authTag
  const combined = Buffer.concat([iv, encrypted, authTag]);

  return combined.toString("base64");
}

/**
 * Decrypt a base64 encrypted string.
 * Expects format: IV (16 bytes) + ciphertext + authTag (16 bytes)
 */
export function decrypt(encryptedBase64: string): string {
  const key = getEncryptionKey();
  const combined = Buffer.from(encryptedBase64, "base64");

  // Extract IV, ciphertext, and authTag
  const iv = combined.subarray(0, IV_LENGTH);
  const authTag = combined.subarray(combined.length - AUTH_TAG_LENGTH);
  const ciphertext = combined.subarray(
    IV_LENGTH,
    combined.length - AUTH_TAG_LENGTH,
  );

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}

/**
 * Generate a new encryption key (for setup).
 * Returns a 64-character hex string.
 */
export function generateEncryptionKey(): string {
  return randomBytes(32).toString("hex");
}
