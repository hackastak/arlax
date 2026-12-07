import { Resend } from "resend";
import { requireEnv } from "./env";

let _resend: Resend | undefined;

/** Lazily created Resend client. */
export function getResend(): Resend {
  _resend ??= new Resend(requireEnv("RESEND_API_KEY"));
  return _resend;
}

/** Verified sender address, e.g. "Tiger Lacrosse <noreply@example.com>". */
export function getEmailFrom(): string {
  return requireEnv("EMAIL_FROM");
}
