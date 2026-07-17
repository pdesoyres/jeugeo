import { defineConfig } from "drizzle-kit";

// drizzle-kit configuration for the migration CLI (`pnpm db:generate` /
// `pnpm db:migrate`). DATABASE_URL is injected into the environment by mise
// (from .env / .env.local); the app itself reads it through src/config.ts.
export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
