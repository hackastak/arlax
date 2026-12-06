/**
 * Logs a failure WITHOUT the error message. Database errors from Drizzle embed
 * the SQL and its parameters, which for these forms are addresses and medical
 * details. Only the error class and a Postgres code (if any) are recorded.
 */
export function safeErrorSummary(context: string, err: unknown): string {
  const name = err instanceof Error ? err.name : "UnknownError";
  const code = pgCode(err);
  return `[profiles] ${context} failed: ${name}${code ? ` (pg ${code})` : ""}`;
}

function pgCode(err: unknown): string | null {
  let cur: unknown = err;
  for (let i = 0; i < 3 && cur && typeof cur === "object"; i++) {
    const code = (cur as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
    cur = (cur as { cause?: unknown }).cause;
  }
  return null;
}

export function logSafeError(context: string, err: unknown): void {
  console.error(safeErrorSummary(context, err));
}
