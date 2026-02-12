import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

import { db, apiKeys } from "~/db/client";
import { getSessionAuth } from "~/lib/auth-helpers";
import { createLogger } from "~/lib/logger";

const logger = createLogger("keys");

export const runtime = "nodejs";

// Delete API key
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authResult = await getSessionAuth();
  if (!authResult.success) return authResult.error;
  const { user } = authResult.auth;

  const { id: keyId } = await params;

  const result = await db
    .delete(apiKeys)
    .where(and(eq(apiKeys.id, keyId), eq(apiKeys.userId, user.id)))
    .returning();

  if (result.length === 0) {
    return NextResponse.json({ error: "API key not found" }, { status: 404 });
  }

  logger.info({ userId: user.id, keyId }, "API key deleted");

  return NextResponse.json({ success: true });
}
