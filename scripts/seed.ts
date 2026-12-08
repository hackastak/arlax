/**
 * Load synthetic seed data (a season, a clinic, divisions, a placeholder waiver
 * and fake families) into a dev or preview database. Usage:
 *
 *   pnpm db:seed
 *
 * Reads DATABASE_URL (and optional SEED_PASSWORD) from .env.local. Safe to run
 * more than once. Refuses to run when NODE_ENV or VERCEL_ENV is "production".
 * If SEED_PASSWORD is not set, a random password is generated and printed once;
 * it only applies to parents created on that run.
 */
import { randomBytes } from "node:crypto";
import { getDb } from "../src/lib/db";
import { assertSeedAllowed, seedDatabase } from "../src/lib/seed/seed";

try {
  process.loadEnvFile(".env.local");
} catch {
  // fall back to the process environment
}

function databaseHost(url: string | undefined): string {
  try {
    return url ? new URL(url).host : "(DATABASE_URL not set)";
  } catch {
    return "(unparseable DATABASE_URL)";
  }
}

async function main() {
  assertSeedAllowed(process.env);

  const fromEnv = process.env.SEED_PASSWORD;
  const password = fromEnv ?? randomBytes(12).toString("base64url");

  console.log(`Seeding ${databaseHost(process.env.DATABASE_URL)} ...`);
  const summary = await seedDatabase(getDb(), { password });

  console.log(
    `Seasons: ${summary.seasonsCreated} created, ${summary.seasons - summary.seasonsCreated} already there.`,
  );
  console.log(`Divisions created: ${summary.divisionsCreated}. Waivers created: ${summary.waiversCreated}.`);
  console.log(
    `Families: ${summary.familiesCreated} created, ${summary.familiesSkipped} already there.`,
  );
  console.log(`Parent sign-ins: ${summary.parentEmails.join(", ")}`);

  if (summary.familiesCreated > 0) {
    console.log(
      fromEnv
        ? "Password for new parents: the SEED_PASSWORD value."
        : `Password for new parents (shown once): ${password}`,
    );
  } else {
    console.log("No new parents, so passwords are unchanged.");
  }
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
