import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/db/schema/drizzle.ts",
  out: "./src/db/migrations",
  dialect: "sqlite",
  dbCredentials: {
    url: process.env.FAB_DATABASE_PATH || "./data/fab.db",
  },
});
