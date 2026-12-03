import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import * as schema from "@/db/schema";
import { provisionAppUser } from "./auth-hooks";
import { getDb } from "./db";
import { sendEmailInBackground } from "./email/send";
import { resetPasswordContent, verifyEmailContent } from "./email/templates";
import { requireEnv } from "./env";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "./validation/auth";

const DAY = 60 * 60 * 24;

function createAuth() {
  const baseURL = requireEnv("BETTER_AUTH_URL");

  return betterAuth({
    secret: requireEnv("BETTER_AUTH_SECRET"),
    baseURL,
    trustedOrigins: [baseURL],
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        rateLimit: schema.rateLimit,
      },
    }),

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      resetPasswordTokenExpiresIn: 60 * 60, // 1 hour
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await sendEmailInBackground({
          to: user.email,
          ...resetPasswordContent({ name: user.name, url }),
        });
      },
    },

    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true, // re-send if an unverified user tries to sign in
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60 * 24, // 24 hours
      sendVerificationEmail: async ({ user, url }) => {
        await sendEmailInBackground({
          to: user.email,
          ...verifyEmailContent({ name: user.name, url }),
        });
      },
    },

    session: {
      expiresIn: 7 * DAY,
      updateAge: DAY, // slide the expiry at most once a day
      freshAge: 10 * 60, // "fresh" for sensitive actions for 10 minutes
    },

    // Built-in rate limiting. Stored in Postgres (rate_limit table) because
    // in-memory counters don't work across serverless instances. Limits are per
    // client IP + path.
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60 * 60, max: 10 },
        "/request-password-reset": { window: 60 * 60, max: 5 },
        "/reset-password": { window: 60 * 60, max: 10 },
        "/send-verification-email": { window: 60 * 60, max: 5 },
      },
    },

    advanced: {
      useSecureCookies: process.env.NODE_ENV === "production",
    },

    databaseHooks: {
      user: {
        create: {
          // Create the linked app profile + default `parent` role.
          // board_admin is never granted here (see scripts/grant-admin.ts).
          after: async (user) => {
            await provisionAppUser(getDb(), {
              id: user.id,
              email: user.email,
              name: user.name,
            });
          },
        },
      },
    },
  });
}

type Auth = ReturnType<typeof createAuth>;
let _auth: Auth | undefined;

/** Lazily created Better Auth instance (reads env on first request). */
export function getAuth(): Auth {
  _auth ??= createAuth();
  return _auth;
}
