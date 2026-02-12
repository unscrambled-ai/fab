import { createHash, randomBytes } from "crypto";

import { eq } from "drizzle-orm";

import { db, apiKeys, users } from "~/db/client";

const API_KEY_PREFIX = "fab_";
const API_KEY_LENGTH = 32;

export function generateApiKey(): {
  key: string;
  prefix: string;
  hash: string;
} {
  const randomPart = randomBytes(API_KEY_LENGTH).toString("base64url");
  const key = `${API_KEY_PREFIX}${randomPart}`;
  const prefix = key.substring(0, API_KEY_PREFIX.length + 8);
  const hash = hashApiKey(key);

  return { key, prefix, hash };
}

export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function isValidApiKeyFormat(key: string): boolean {
  return (
    key.startsWith(API_KEY_PREFIX) && key.length > API_KEY_PREFIX.length + 8
  );
}

export async function validateApiKey(key: string) {
  if (!isValidApiKeyFormat(key)) {
    return null;
  }

  const hash = hashApiKey(key);

  const [result] = await db
    .select({
      apiKey: apiKeys,
      user: users,
    })
    .from(apiKeys)
    .innerJoin(users, eq(apiKeys.userId, users.id))
    .where(eq(apiKeys.keyHash, hash))
    .limit(1);

  if (!result) {
    return null;
  }

  // Check if key is expired
  if (result.apiKey.expiresAt && result.apiKey.expiresAt < new Date()) {
    return null;
  }

  // Update last used timestamp
  await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKeys.id, result.apiKey.id));

  return result.user;
}
