/** App roles. Stored in `user_roles`, separate from the Better Auth user. */
export const APP_ROLES = ["parent", "board_admin"] as const;
export type AppRole = (typeof APP_ROLES)[number];

/** Granted automatically at sign-up. `board_admin` is NEVER self-serve:
 *  it is granted only by `pnpm admin:grant <email>` (scripts/grant-admin.ts). */
export const DEFAULT_ROLE: AppRole = "parent";

export function isAppRole(value: unknown): value is AppRole {
  return typeof value === "string" && (APP_ROLES as readonly string[]).includes(value);
}

export function hasRole(roles: readonly string[], role: AppRole): boolean {
  return roles.includes(role);
}
