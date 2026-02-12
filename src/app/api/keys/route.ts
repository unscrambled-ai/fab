import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db, apiKeys } from "~/db/client";
import { generateApiKey } from "~/lib/apiKey";
import { getSessionAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const logger = createLogger("keys");

export const runtime = "nodejs";

const createKeySchema = z.object({
  name: z.string().min(1).max(100),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

// List API keys
export async function GET() {
  const authResult = await getSessionAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const keyList = await db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      keyPrefix: apiKeys.keyPrefix,
      lastUsedAt: apiKeys.lastUsedAt,
      expiresAt: apiKeys.expiresAt,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.userId, user.id))
    .orderBy(apiKeys.createdAt);

  return NextResponse.json({ keys: keyList });
}

// Create API key
export async function POST(request: NextRequest) {
  const authResult = await getSessionAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const body = await request.json();
  const parsed = createKeySchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const { name, expiresInDays } = parsed.data;

  const { key, prefix, hash } = generateApiKey();

  const expiresAt = expiresInDays
    ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
    : null;

  const [apiKey] = await db
    .insert(apiKeys)
    .values({
      userId: user.id,
      name,
      keyHash: hash,
      keyPrefix: prefix,
      expiresAt,
    })
    .returning();

  logger.info({ userId: user.id, keyId: apiKey.id, name }, "API key created");

  // Return the full key only once - it won't be retrievable later
  return NextResponse.json({
    key: {
      id: apiKey.id,
      name: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      expiresAt: apiKey.expiresAt,
      createdAt: apiKey.createdAt,
      // The actual key is only returned on creation
      secret: key,
    },
  });
}
