import { sql } from "drizzle-orm";

import { standardTimestamp } from "./standardTimestamp";

export const createdAt = standardTimestamp("created_at")
  .notNull()
  .default(sql`(unixepoch() * 1000)`);
