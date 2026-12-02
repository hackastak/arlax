import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import * as schema from "@/db/schema";
import { getDb } from "./db";
import { requireEnv } from "./env";

function createAuth() {
  return betterAuth({
    secret: requireEnv("BETTER_AUTH_SECRET"),
    baseURL: requireEnv("BETTER_AUTH_URL"),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),

    // TODO(auth-method): choose ONE primary sign-in method before launch.
    //  Option A: email + password
    //    emailAndPassword: { enabled: true, requireEmailVerification: true },
    //  Option B (recommended for parents): magic link via Resend
    //    import { magicLink } from "better-auth/plugins";
    //    plugins: [magicLink({ sendMagicLink: async ({ email, url }) => {
    //      await getResend().emails.send({ from: getEmailFrom(), to: email,
    //        subject: "Your TigerLAX sign-in link", text: url });
    //    } })],
    //  Watch Resend's free-tier daily cap (100/day): magic links count toward it.
    //  Until one is enabled, no one can sign in.

    // TODO(app-users): when Better Auth creates a `user`, also create the app
    //  profile row in `users` (auth_user_id = user.id) and grant the default
    //  `parent` role in `user_roles`:
    //    databaseHooks: { user: { create: { after: async (u) => { ... } } } },
    //  Board admin role is granted manually / by another admin, never at signup.
  });
}

type Auth = ReturnType<typeof createAuth>;
let _auth: Auth | undefined;

/** Lazily created Better Auth instance (reads env on first request). */
export function getAuth(): Auth {
  _auth ??= createAuth();
  return _auth;
}
