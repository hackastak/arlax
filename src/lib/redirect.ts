/**
 * Returns `value` only if it is a safe same-origin relative path; otherwise the
 * fallback. Prevents open redirects through `?next=`.
 */
export function safeNextPath(
  value: string | null | undefined,
  fallback = "/account",
): string {
  if (!value || !value.startsWith("/")) return fallback;
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback;
  try {
    const base = "http://localhost";
    if (new URL(value, base).origin !== base) return fallback;
  } catch {
    return fallback;
  }
  return value;
}
