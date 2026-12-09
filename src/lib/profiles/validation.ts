import { z } from "zod";
import { divisionGender, guardianRelationship } from "@/db/schema";

// Enum values come from the schema so the forms can't drift from the database.
export const RELATIONSHIPS = guardianRelationship.enumValues;
export const RELATIONSHIP_LABELS: Record<(typeof RELATIONSHIPS)[number], string> = {
  mother: "Mother",
  father: "Father",
  stepparent: "Stepparent",
  grandparent: "Grandparent",
  legal_guardian: "Legal guardian",
  other: "Other",
};

/**
 * The club fields boys teams only (DECISIONS.md, 2026-12-08), so players are
 * boys. `girls` and `coed` stay in the schema enum; add `girls` back here if a
 * girls team returns.
 */
export const PLAYER_GENDERS = ["boys"] as const satisfies readonly (typeof divisionGender.enumValues)[number][];
export const MIN_BIRTH_YEAR = 1990;

/** Reads only the listed keys from FormData (no mass assignment); missing -> "". */
export function readForm(formData: FormData, keys: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of keys) {
    const v = formData.get(key);
    out[key] = typeof v === "string" ? v : "";
  }
  return out;
}

const required = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `Enter ${label}.`)
    .max(max, `Use at most ${max} characters.`);

const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .transform((v) => (v === "" ? null : v));

function isPhone(v: string): boolean {
  if (!/^\+?[\d\s().-]+$/.test(v)) return false;
  const digits = v.replace(/\D/g, "").length;
  return digits >= 10 && digits <= 15;
}

const phone = z
  .string()
  .trim()
  .min(1, "Enter a phone number.")
  .max(30, "Use at most 30 characters.")
  .refine(isPhone, "Enter a valid phone number.");

const optionalPhone = z
  .string()
  .trim()
  .max(30, "Use at most 30 characters.")
  .refine((v) => v === "" || isPhone(v), "Enter a valid phone number.")
  .transform((v) => (v === "" ? null : v));

// ---------------------------------------------------------------- guardian ---
export const GUARDIAN_KEYS = [
  "fullName",
  "phone",
  "addressLine1",
  "addressLine2",
  "city",
  "state",
  "postalCode",
] as const;

export const guardianProfileSchema = z.object({
  fullName: required("your name", 100),
  phone,
  addressLine1: required("a street address", 120),
  addressLine2: optional(120),
  city: required("a city", 80),
  state: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Use the 2-letter state code, e.g. TX."),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{5}(-\d{4})?$/, "Enter a ZIP code like 76010 or 76010-1234."),
});
export type GuardianProfileInput = z.output<typeof guardianProfileSchema>;

// ------------------------------------------------------------------ player ---
export const PLAYER_KEYS = [
  "firstName",
  "lastName",
  "preferredName",
  "birthDate",
  "gender",
  "gradYear",
  "relationship",
] as const;

function isRealIsoDate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export const todayIso = () => new Date().toISOString().slice(0, 10);

export const playerSchema = z.object({
  firstName: required("a first name", 60),
  lastName: required("a last name", 60),
  preferredName: optional(60),
  birthDate: z
    .string()
    .trim()
    .refine(isRealIsoDate, "Enter a valid birth date.")
    .refine((v) => v <= todayIso(), "Birth date can't be in the future.")
    .refine((v) => v >= `${MIN_BIRTH_YEAR}-01-01`, `Birth date must be ${MIN_BIRTH_YEAR} or later.`),
  gender: z.enum(PLAYER_GENDERS, { error: "Tiger Lacrosse currently has boys teams only." }),
  gradYear: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{4}$/.test(v), "Enter a 4-digit year.")
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (v >= 2000 && v <= 2050), "Enter a year between 2000 and 2050."),
  relationship: z.enum(RELATIONSHIPS, { error: "Choose your relationship to the player." }),
});
export type PlayerInput = z.output<typeof playerSchema>;

// ------------------------------------------------------------------ health ---
export const HEALTH_KEYS = [
  "medicalConditions",
  "allergies",
  "medications",
  "physicianName",
  "physicianPhone",
  "insuranceInfo",
  "emergencyContactName",
  "emergencyContactPhone",
  "emergencyContactRelationship",
  "notes",
] as const;

export const healthInfoSchema = z.object({
  medicalConditions: optional(2000),
  allergies: optional(2000),
  medications: optional(2000),
  physicianName: optional(120),
  physicianPhone: optionalPhone,
  insuranceInfo: optional(500),
  emergencyContactName: optional(120),
  emergencyContactPhone: optionalPhone,
  emergencyContactRelationship: optional(60),
  notes: optional(2000),
});
export type HealthInfoInput = z.output<typeof healthInfoSchema>;

/** zod issues -> { field: message }. Messages are ours; they never echo input. */
export function toFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
