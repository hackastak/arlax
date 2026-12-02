import { z } from "zod";

/**
 * Lazy, guarded env access. Nothing here runs at import time, so `next build`
 * succeeds without real env vars. Each client calls `requireEnv` the first time
 * it is actually used at runtime.
 */
const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(1),
  BETTER_AUTH_URL: z.string().min(1),
  STRIPE_SECRET_KEY: z.string().min(1),
  STRIPE_WEBHOOK_SECRET: z.string().min(1),
  RESEND_API_KEY: z.string().min(1),
  EMAIL_FROM: z.string().min(1),
});

export type ServerEnvKey = keyof z.infer<typeof serverEnvSchema>;

export function requireEnv(key: ServerEnvKey): string {
  const parsed = serverEnvSchema.shape[key].safeParse(process.env[key]);
  if (!parsed.success) {
    throw new Error(
      `Missing required environment variable ${key}. See .env.example.`,
    );
  }
  return parsed.data;
}
