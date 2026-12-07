export type EmailContent = { subject: string; text: string; html: string };

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function layout(heading: string, intro: string, url: string, cta: string, outro: string) {
  const u = escapeHtml(url);
  return `<!doctype html>
<html><body style="font-family: system-ui, sans-serif; line-height: 1.5; color: #111;">
<h1 style="font-size: 20px;">${escapeHtml(heading)}</h1>
<p>${escapeHtml(intro)}</p>
<p><a href="${u}" style="display:inline-block;padding:10px 16px;background:#111;color:#fff;text-decoration:none;border-radius:6px;">${escapeHtml(cta)}</a></p>
<p>If the button doesn't work, copy this link into your browser:<br><a href="${u}">${u}</a></p>
<p style="color:#555;">${escapeHtml(outro)}</p>
</body></html>`;
}

export function verifyEmailContent(params: { name: string; url: string }): EmailContent {
  const intro = `Hi ${params.name}, confirm your email address to finish creating your Tiger Lacrosse account.`;
  const outro = "If you didn't create this account, you can ignore this email.";
  return {
    subject: "Confirm your Tiger Lacrosse email",
    text: `${intro}\n\n${params.url}\n\n${outro}`,
    html: layout("Confirm your email", intro, params.url, "Confirm email", outro),
  };
}

export function resetPasswordContent(params: { name: string; url: string }): EmailContent {
  const intro = `Hi ${params.name}, we received a request to reset your Tiger Lacrosse password. This link expires in 1 hour.`;
  const outro = "If you didn't ask for this, you can ignore this email; your password won't change.";
  return {
    subject: "Reset your Tiger Lacrosse password",
    text: `${intro}\n\n${params.url}\n\n${outro}`,
    html: layout("Reset your password", intro, params.url, "Reset password", outro),
  };
}
