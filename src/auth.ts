import { betterAuth } from "better-auth";
import type { Auth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import { db } from "./db/client";
import * as schema from "./db/schema/index";
import { env } from "./lib/env";
import { createLogger } from "./lib/logger";

const logger = createLogger("better-auth");

export const auth: Auth = betterAuth({
  // Secret used for signing session tokens and other auth data
  // Generate with: openssl rand -base64 32
  secret: env.SESSION_SECRET,
  appName: "Fab",

  // Logging configuration
  logger: {
    disabled: false,
    level: "debug",
    log: (level, message, ...args) => {
      // Downgrade expected authentication failures from error to warn
      const messageStr = typeof message === "string" ? message : "";
      const expectedAuthFailurePatterns = [
        "User not found",
        "Invalid password",
        "Invalid email or password",
        "Credential account not found",
        "Password not found",
        "Password is too short",
        "Password is too long",
      ];
      const isExpectedAuthFailure = expectedAuthFailurePatterns.some(
        (pattern) => messageStr.includes(pattern),
      );

      if (level === "debug") {
        logger.debug(message, ...args);
      } else if (level === "warn") {
        logger.warn(message, ...args);
      } else if (level === "error") {
        if (isExpectedAuthFailure) {
          logger.warn(message, ...args);
        } else {
          logger.error(message, ...args);
        }
      } else {
        logger.info(message, ...args);
      }
    },
  },

  // Trusted origins for CSRF protection
  trustedOrigins:
    env.NODE_ENV === "production"
      ? ["https://fab.runlightyear.com"]
      : ["http://localhost:3005"],

  emailAndPassword: {
    enabled: true,
  },

  database: drizzleAdapter(db, {
    provider: "sqlite",
    schema,
  }),

  advanced: {
    cookiePrefix: "fab",
    database: {
      generateId: false, // Use Drizzle $defaultFn for UUID generation
    },
  },

  // Map table names to our naming convention
  user: {
    modelName: "users",
  },
  session: {
    modelName: "authSessions",
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // Update session expiry every 24 hours
    cookieCache: {
      enabled: true,
      maxAge: 60 * 5, // Cache session in cookie for 5 minutes
    },
  },
  account: {
    modelName: "accounts",
  },
  verification: {
    modelName: "verifications",
  },
});

// Export auth types for use in other files
export type Session = typeof auth.$Infer.Session.session;
export type User = typeof auth.$Infer.Session.user;
