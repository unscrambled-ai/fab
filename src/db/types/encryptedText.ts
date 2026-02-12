import { customType } from "drizzle-orm/sqlite-core";

import { decrypt, encrypt } from "~/lib/encryption";

/**
 * Encrypted text column type.
 * Automatically encrypts data on insert/update and decrypts on select.
 * Uses AES-256-GCM symmetric encryption with the FAB_ENCRYPTION_KEY.
 *
 * Usage:
 *   encryptedText("column_name")
 *
 * The value stored in the database is a base64 string containing:
 * IV (16 bytes) + ciphertext + authTag (16 bytes)
 */
export const encryptedText = customType<{
  data: string;
  driverData: string;
}>({
  dataType() {
    return "text";
  },
  toDriver(value: string): string {
    // Encrypt before storing in database
    return encrypt(value);
  },
  fromDriver(value: string): string {
    // Decrypt when reading from database
    return decrypt(value);
  },
});
