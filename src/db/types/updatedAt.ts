import { sql } from "drizzle-orm";

import { standardTimestamp } from "./standardTimestamp";

export const updatedAt = standardTimestamp("updated_at")
  .notNull()
  .default(sql`(unixepoch() * 1000)`)
  .$defaultFn(() => new Date())
  .$onUpdateFn(() => new Date());
