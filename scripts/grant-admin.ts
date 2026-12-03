/**
 * Grant the board_admin role by email. Usage:
 *
 *   pnpm admin:grant person@example.com
 *
 * Reads DATABASE_URL from .env.local. The person must already have signed up.
 * Writes an admin_audit_log entry. This is the ONLY way to create an admin.
 */
import { getDb } from "../src/lib/db";
import { grantBoardAdmin } from "../src/lib/grant-admin";

try {
  process.loadEnvFile(".env.local");
} catch {
  // fall back to the process environment
}

async function main() {
  const email = process.argv[2];
  if (!email || !email.includes("@")) {
    console.error("Usage: pnpm admin:grant <email>");
    return 1;
  }

  const result = await grantBoardAdmin(getDb(), email);
  switch (result.status) {
    case "granted":
      console.log(`Granted board_admin to ${email} (user ${result.userId}).`);
      return 0;
    case "already_admin":
      console.log(`${email} is already a board_admin. No change.`);
      return 0;
    case "not_found":
      console.error(
        `No app user with email ${email}. They must sign up (and verify their email) first.`,
      );
      return 1;
  }
}

main()
  .then((code) => process.exit(code))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
