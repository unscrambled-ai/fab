import pinoLogger from "pino";

// Note: Don't use transport option in Next.js - it uses worker threads that
// conflict with Next.js bundler. Instead, pipe to pino-pretty externally
// (the dev script does: next dev | pino-pretty)
export const logger = pinoLogger({
  level: process.env.LOG_LEVEL || "info",
});

export const createLogger = (name: string) => logger.child({ name });
