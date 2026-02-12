import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";

import { auth } from "~/auth";
import type { Session } from "~/auth";
import { db, apiKeys, users } from "~/db/client";
import type { User } from "~/db/schema/users";
import { hashApiKey, isValidApiKeyFormat } from "~/lib/apiKey";
import { createLogger } from "~/lib/logger";

const logger = createLogger("auth-helpers");

export interface AuthContext {
  user: User;
  authMethod: "session" | "apiKey";
  session?: Session;
}

export type AuthResult =
  | { success: true; auth: AuthContext }
  | { success: false; error: NextResponse };

/**
 * Get authenticated user from request.
 * Supports both session cookie and API key authentication.
 */
export async function getAuth(): Promise<AuthResult> {
  const headersList = await headers();

  // Try API key first (Authorization header)
  const authHeader = headersList.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const apiKey = authHeader.substring(7);

    if (isValidApiKeyFormat(apiKey)) {
      const keyHash = hashApiKey(apiKey);
      const results = await db
        .select({
          apiKey: apiKeys,
          user: users,
        })
        .from(apiKeys)
        .innerJoin(users, eq(apiKeys.userId, users.id))
        .where(eq(apiKeys.keyHash, keyHash))
        .limit(1);

      const result = results[0];

      if (result) {
        // Check if key is expired
        if (result.apiKey.expiresAt && result.apiKey.expiresAt < new Date()) {
          return {
            success: false,
            error: NextResponse.json(
              { error: "API key expired" },
              { status: 401 },
            ),
          };
        }

        // Update last used timestamp (fire and forget)
        db.update(apiKeys)
          .set({ lastUsedAt: new Date() })
          .where(eq(apiKeys.id, result.apiKey.id))
          .then(() => {})
          .catch(() => {});

        return {
          success: true,
          auth: { user: result.user, authMethod: "apiKey" },
        };
      }
    }

    return {
      success: false,
      error: NextResponse.json({ error: "Invalid API key" }, { status: 401 }),
    };
  }

  // Try BetterAuth session
  try {
    const session = await auth.api.getSession({
      headers: headersList,
    });

    if (session?.user) {
      // Fetch full user from database
      const results = await db
        .select()
        .from(users)
        .where(eq(users.id, session.user.id))
        .limit(1);

      const user = results[0];

      if (user) {
        return {
          success: true,
          auth: {
            user,
            authMethod: "session",
            session: session.session,
          },
        };
      } else {
        logger.error(
          { userId: session.user.id },
          "Session valid but user not found in DB",
        );
      }
    } else {
      logger.debug("No session found");
    }
  } catch (err) {
    // BetterAuth session check failed - return auth required
    logger.error({ err }, "Session check failed");
  }

  return {
    success: false,
    error: NextResponse.json(
      { error: "Authentication required" },
      { status: 401 },
    ),
  };
}

/**
 * Get authenticated user from session only (no API key).
 * Used for operations that shouldn't be done via API key (like managing API keys).
 */
export async function getSessionAuth(): Promise<AuthResult> {
  const headersList = await headers();

  const session = await auth.api.getSession({
    headers: headersList,
  });

  if (!session?.user) {
    return {
      success: false,
      error: NextResponse.json({ error: "Session required" }, { status: 401 }),
    };
  }

  // Fetch full user from database
  const results = await db
    .select()
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  const user = results[0];

  if (!user) {
    return {
      success: false,
      error: NextResponse.json({ error: "User not found" }, { status: 401 }),
    };
  }

  return {
    success: true,
    auth: {
      user,
      authMethod: "session",
      session: session.session,
    },
  };
}
