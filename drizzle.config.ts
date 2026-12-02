import { defineConfig } from "drizzle-kit";

// Load .env.local if present (Node >= 20.12). `generate` needs no DB connection;
// `migrate` and `studio` do.
try {
  process.loadEnvFile(".env.local");
} catch {
  // no .env.local: fine for `db:generate`
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
  strict: true,
  verbose: true,
});
