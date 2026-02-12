import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { db, credentials, CREDENTIAL_TYPES } from "~/db/client";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const logger = createLogger("credentials");

export const runtime = "nodejs";

const createCredentialSchema = z.object({
  type: z.enum(CREDENTIAL_TYPES),
  value: z.string().min(1),
  label: z.string().optional(),
});

// List credentials (without values)
export async function GET() {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const credentialList = await db
    .select({
      id: credentials.id,
      type: credentials.type,
      label: credentials.label,
      createdAt: credentials.createdAt,
      updatedAt: credentials.updatedAt,
    })
    .from(credentials)
    .where(eq(credentials.userId, user.id))
    .orderBy(credentials.type);

  return NextResponse.json({ credentials: credentialList });
}

// Create or update credential
export async function POST(request: NextRequest) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const body = await request.json();
  const parsed = createCredentialSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.errors[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  const { type, value, label } = parsed.data;

  // Check if credential already exists
  const existing = await db
    .select()
    .from(credentials)
    .where(and(eq(credentials.userId, user.id), eq(credentials.type, type)))
    .limit(1);

  let credential;

  if (existing.length > 0) {
    // Update existing credential
    const [updated] = await db
      .update(credentials)
      .set({
        encryptedValue: value,
        label,
        updatedAt: new Date(),
      })
      .where(and(eq(credentials.userId, user.id), eq(credentials.type, type)))
      .returning();

    credential = updated;
    logger.info({ userId: user.id, type }, "Credential updated");
  } else {
    // Create new credential
    const [created] = await db
      .insert(credentials)
      .values({
        userId: user.id,
        type,
        encryptedValue: value,
        label,
      })
      .returning();

    credential = created;
    logger.info({ userId: user.id, type }, "Credential created");
  }

  return NextResponse.json(
    {
      credential: {
        id: credential.id,
        type: credential.type,
        label: credential.label,
        createdAt: credential.createdAt,
        updatedAt: credential.updatedAt,
      },
    },
    { status: existing.length > 0 ? 200 : 201 },
  );
}
