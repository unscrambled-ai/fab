import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, credentials, CREDENTIAL_TYPES, CredentialType } from "~/db/client";
import { validateApiKey } from "~/lib/apiKey";
import { getAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const logger = createLogger("credentials");

export const runtime = "nodejs";

// Helper to get user - supports session auth and API key
async function getUser(request: NextRequest) {
  // Try session auth first
  const authResult = await getAuth();
  if (authResult.success) {
    return { user: authResult.auth.user, error: null };
  }

  // Try API key from Authorization header
  const authHeader = request.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const apiKey = authHeader.slice(7);
    const user = await validateApiKey(apiKey);
    if (user) {
      return { user, error: null };
    }
    return {
      user: null,
      error: NextResponse.json({ error: "Invalid API key" }, { status: 401 }),
    };
  }

  return { user: null, error: authResult.error };
}

// Get credential (optionally reveal value)
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ type: string }> },
) {
  const { user, error } = await getUser(request);
  if (!user) return error;

  const { type } = await params;

  if (!CREDENTIAL_TYPES.includes(type as CredentialType)) {
    return NextResponse.json(
      { error: "Invalid credential type" },
      { status: 400 },
    );
  }

  const searchParams = request.nextUrl.searchParams;
  const reveal = searchParams.get("reveal") === "true";

  const result = await db
    .select()
    .from(credentials)
    .where(and(eq(credentials.userId, user.id), eq(credentials.type, type)))
    .limit(1);

  const credential = result[0];

  if (!credential) {
    return NextResponse.json(
      { error: "Credential not found" },
      { status: 404 },
    );
  }

  const response: {
    id: string;
    type: string;
    label: string | null;
    createdAt: Date;
    updatedAt: Date;
    value?: string;
  } = {
    id: credential.id,
    type: credential.type,
    label: credential.label,
    createdAt: credential.createdAt,
    updatedAt: credential.updatedAt,
  };

  if (reveal) {
    // encryptedValue is auto-decrypted by the encryptedText type
    response.value = credential.encryptedValue;
    logger.info({ userId: user.id, type }, "Credential revealed");
  }

  return NextResponse.json({ credential: response });
}

// Delete credential
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ type: string }> },
) {
  const authResult = await getAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const { type } = await params;

  if (!CREDENTIAL_TYPES.includes(type as CredentialType)) {
    return NextResponse.json(
      { error: "Invalid credential type" },
      { status: 400 },
    );
  }

  const result = await db
    .delete(credentials)
    .where(and(eq(credentials.userId, user.id), eq(credentials.type, type)))
    .returning();

  if (result.length === 0) {
    return NextResponse.json(
      { error: "Credential not found" },
      { status: 404 },
    );
  }

  logger.info({ userId: user.id, type }, "Credential deleted");

  return NextResponse.json({ success: true });
}
