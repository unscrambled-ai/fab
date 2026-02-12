import { text } from "drizzle-orm/sqlite-core";

/**
 * Standard UUID primary key with auto-generated random value.
 * Use this for all table primary keys to ensure consistent settings.
 */
export const standardId = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
