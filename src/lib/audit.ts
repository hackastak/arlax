/**
 * Helpers for admin_audit_log payloads. Medical/health fields must never reach
 * the audit log, so strip them (deny-list, recursive) before inserting.
 */
const SENSITIVE_KEYS = new Set([
  "medicalConditions",
  "allergies",
  "medications",
  "physicianName",
  "physicianPhone",
  "insuranceInfo",
  "notes",
  "medical_conditions",
  "physician_name",
  "physician_phone",
  "insurance_info",
]);

export function redactAuditPayload<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((v) => redactAuditPayload(v)) as unknown as T;
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k)) continue;
      out[k] = redactAuditPayload(v);
    }
    return out as T;
  }
  return value;
}
