export type FormState = {
  status: "idle" | "error";
  /** Form-level message (safe text only). */
  message?: string;
  /** Per-field messages from zod. */
  errors?: Record<string, string>;
  /** What the user typed, so the form can be re-filled after an error. */
  values?: Record<string, string>;
};

export const initialFormState: FormState = { status: "idle" };
