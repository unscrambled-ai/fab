import { integer } from "drizzle-orm/sqlite-core";

/**
 * Standard timestamp column stored as integer (unix milliseconds).
 * Returns JavaScript Date objects on read, accepts Date objects on write.
 */
export const standardTimestamp = (name: string) =>
  integer(name, { mode: "timestamp_ms" });
