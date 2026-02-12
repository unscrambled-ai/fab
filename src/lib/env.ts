import { z } from "zod";

// Check if we're in Next.js build phase (static analysis/page collection)
// During build, we don't have access to runtime secrets, so we skip validation
const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    PORT: z.coerce.number().default(3005),

    // SQLite database file path
    FAB_DATABASE_PATH: z.string().default("./data/fab.db"),

    // Redis/Valkey: either direct URL (local/dev) or host/port + injected password
    FAB_REDIS_URL: z.string().optional(),
    FAB_VALKEY_HOST: z.string().optional(),
    FAB_VALKEY_PORT: z.coerce.number().int().optional(),
    FAB_VALKEY_USERNAME: z.string().optional(),
    FAB_VALKEY_PASSWORD: z.string().optional(),

    SESSION_SECRET: isBuildPhase
      ? z.string().default("build_phase_placeholder_secret__________")
      : z.string().min(32),
    GITHUB_PAT: z.string().optional(),

    // Encryption key for credentials (64-char hex string = 32 bytes)
    FAB_ENCRYPTION_KEY: isBuildPhase
      ? z.string().default("0".repeat(64))
      : z.string().length(64).optional(),
  })
  .superRefine((value, ctx) => {
    // Skip redis validation during build phase
    if (isBuildPhase) return;

    const hasRedisUrl = Boolean(value.FAB_REDIS_URL);
    const hasValkeyParts =
      Boolean(value.FAB_VALKEY_HOST) &&
      Boolean(value.FAB_VALKEY_PORT) &&
      Boolean(value.FAB_VALKEY_USERNAME) &&
      Boolean(value.FAB_VALKEY_PASSWORD);

    if (!hasRedisUrl && !hasValkeyParts) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Either FAB_REDIS_URL or FAB_VALKEY_* (HOST, PORT, USERNAME, PASSWORD) is required",
        path: ["FAB_REDIS_URL"],
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

let _env: Env | null = null;

export function getEnv(): Env {
  if (_env) return _env;

  const nodeEnv = process.env.NODE_ENV ?? "development";

  if (nodeEnv !== "production") {
    process.env.FAB_DATABASE_PATH ??= "./data/fab.db";
    process.env.FAB_REDIS_URL ??= "redis://localhost:6379";
    process.env.SESSION_SECRET ??=
      "dev_session_secret__replace_me________________";
    // Dev encryption key - DO NOT use in production
    process.env.FAB_ENCRYPTION_KEY ??=
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  }

  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    throw new Error(`Invalid environment variables: ${result.error}`);
  }

  _env = result.data;
  return _env;
}

export const env = new Proxy({} as Env, {
  get(_, prop: keyof Env) {
    return getEnv()[prop];
  },
});
