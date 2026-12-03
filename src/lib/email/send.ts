import { after } from "next/server";
import { getEmailFrom, getResend } from "@/lib/resend";

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export async function sendEmail(email: OutgoingEmail): Promise<void> {
  const { error } = await getResend().emails.send({
    from: getEmailFrom(),
    to: email.to,
    subject: email.subject,
    text: email.text,
    html: email.html,
  });
  if (error) {
    throw new Error(`Resend failed to send email: ${error.message}`);
  }
}

/**
 * Sends after the response is returned so response time doesn't reveal whether
 * an account exists (email enumeration). Errors are logged, never thrown to the
 * client. Falls back to awaiting if called outside a request scope.
 */
export async function sendEmailInBackground(email: OutgoingEmail): Promise<void> {
  const run = () =>
    sendEmail(email).catch((err) => {
      console.error("[email] send failed:", err instanceof Error ? err.message : err);
    });
  try {
    after(run);
  } catch {
    await run();
  }
}
