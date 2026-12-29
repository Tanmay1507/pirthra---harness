import nodemailer, { Transporter } from 'nodemailer';

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendEmailResult {
  delivered: boolean;
  provider: 'resend' | 'smtp' | 'console';
  error?: string;
}

let cachedSmtpTransporter: Transporter | null = null;
let cachedSmtpSignature = '';

function getEmailFrom(): string {
  return process.env.EMAIL_FROM?.trim() || 'Pithra <noreply@pithra.local>';
}

function getReplyTo(): string | undefined {
  const val = process.env.EMAIL_REPLY_TO?.trim();
  return val || undefined;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSmtpTransporter(): Transporter | null {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) return null;

  const port = Number(process.env.SMTP_PORT?.trim() || '587');
  const secure = process.env.SMTP_SECURE?.trim().toLowerCase() === 'true' || port === 465;
  const user = process.env.SMTP_USER?.trim() || '';
  const pass = process.env.SMTP_PASS?.trim() || '';

  const signature = `${host}:${port}:${secure}:${user}:${pass ? '1' : '0'}`;
  if (cachedSmtpTransporter && cachedSmtpSignature === signature) {
    return cachedSmtpTransporter;
  }

  cachedSmtpTransporter = nodemailer.createTransport({
    host,
    port: Number.isFinite(port) ? port : 587,
    secure,
    ...(user ? { auth: { user, pass } } : {}),
  });
  cachedSmtpSignature = signature;
  return cachedSmtpTransporter;
}

/**
 * Sends a single email using the configured transport:
 * 1. Resend HTTPS API (when RESEND_API_KEY is set)
 * 2. SMTP via nodemailer (when SMTP_HOST is set)
 * 3. Dev console fallback (when neither is configured)
 */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const from = getEmailFrom();
  const replyTo = getReplyTo();
  const resendKey = process.env.RESEND_API_KEY?.trim();

  if (resendKey) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [input.to],
          subject: input.subject,
          html: input.html,
          text: input.text,
          ...(replyTo ? { reply_to: replyTo } : {}),
        }),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        const msg = `Resend API error (${response.status}): ${errBody || response.statusText}`;
        console.error('[Pithra Email]', msg);
        return { delivered: false, provider: 'resend', error: msg };
      }

      return { delivered: true, provider: 'resend' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown Resend error';
      console.error('[Pithra Email] Resend request failed:', msg);
      return { delivered: false, provider: 'resend', error: msg };
    }
  }

  const transporter = getSmtpTransporter();
  if (transporter) {
    try {
      await transporter.sendMail({
        from,
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text,
        ...(replyTo ? { replyTo } : {}),
      });
      return { delivered: true, provider: 'smtp' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown SMTP error';
      console.error('[Pithra Email] SMTP send failed:', msg);
      return { delivered: false, provider: 'smtp', error: msg };
    }
  }

  if (process.env.NODE_ENV === 'production') {
    console.warn(
      '[Pithra Email] No RESEND_API_KEY or SMTP_HOST configured in production. Email not sent to:',
      input.to
    );
  }

  console.info(
    `[Pithra Email][Dev Console]\nFrom: ${from}${replyTo ? `\nReply-To: ${replyTo}` : ''}\nTo: ${input.to}\nSubject: ${input.subject}\n---\n${input.text}\n---`
  );
  return { delivered: true, provider: 'console' };
}

function renderBrandedLayout(options: {
  title: string;
  previewText: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const safeTitle = escapeHtml(options.title);
  const safePreview = escapeHtml(options.previewText);
  const ctaBlock =
    options.ctaLabel && options.ctaUrl
      ? `
        <div style="margin: 28px 0;">
          <a href="${escapeHtml(options.ctaUrl)}"
             style="display: inline-block; background: #18181b; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 14px; padding: 12px 22px; border-radius: 10px;">
            ${escapeHtml(options.ctaLabel)}
          </a>
        </div>
        <p style="margin: 0 0 16px; font-size: 12px; color: #71717a; word-break: break-all;">
          Or copy and paste this link into your browser:<br />
          <a href="${escapeHtml(options.ctaUrl)}" style="color: #3f3f46;">${escapeHtml(options.ctaUrl)}</a>
        </p>
      `
      : '';

  const footer = options.footerNote
    ? escapeHtml(options.footerNote)
    : 'You received this email because of your account on Pithra.';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #18181b;">
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">${safePreview}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 560px; background: #ffffff; border: 1px solid #e4e4e7; border-radius: 14px; overflow: hidden;">
          <tr>
            <td style="padding: 24px 28px; border-bottom: 1px solid #f4f4f5; background: #fafafa;">
              <div style="font-size: 18px; font-weight: 700; letter-spacing: -0.02em; color: #09090b;">Pithra</div>
            </td>
          </tr>
          <tr>
            <td style="padding: 28px;">
              <h1 style="margin: 0 0 14px; font-size: 20px; line-height: 1.3; font-weight: 600; color: #09090b;">${safeTitle}</h1>
              <div style="font-size: 14px; line-height: 1.65; color: #3f3f46;">
                ${options.bodyHtml}
              </div>
              ${ctaBlock}
            </td>
          </tr>
          <tr>
            <td style="padding: 18px 28px; border-top: 1px solid #f4f4f5; background: #fafafa; font-size: 12px; line-height: 1.5; color: #71717a;">
              ${footer}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendVerificationEmail(
  to: string,
  name: string,
  verifyUrl: string
): Promise<SendEmailResult> {
  const safeName = escapeHtml(name || 'there');
  const subject = 'Verify your Pithra email address';
  const html = renderBrandedLayout({
    title: 'Verify your email address',
    previewText: 'Confirm your email to finish setting up your Pithra account.',
    bodyHtml: `
      <p style="margin: 0 0 14px;">Hi ${safeName},</p>
      <p style="margin: 0 0 14px;">Thanks for signing up for Pithra. Please confirm your email address by clicking the button below. This link expires in 24 hours.</p>
    `,
    ctaLabel: 'Verify Email',
    ctaUrl: verifyUrl,
    footerNote: 'If you did not create a Pithra account, you can safely ignore this email.',
  });
  const text = `Hi ${name || 'there'},\n\nThanks for signing up for Pithra. Please verify your email address by opening this link (expires in 24 hours):\n\n${verifyUrl}\n\nIf you did not create a Pithra account, you can safely ignore this email.`;
  return sendEmail({ to, subject, html, text });
}

export async function sendWelcomeEmail(
  to: string,
  name: string,
  appUrl?: string
): Promise<SendEmailResult> {
  const safeName = escapeHtml(name || 'there');
  const subject = 'Welcome to Pithra';
  const html = renderBrandedLayout({
    title: 'Welcome to Pithra',
    previewText: 'Your Pithra account is ready.',
    bodyHtml: `
      <p style="margin: 0 0 14px;">Hi ${safeName},</p>
      <p style="margin: 0 0 14px;">Your Pithra account is verified and ready to use. You can connect your Gemini or OpenRouter API key in Settings and switch models mid-thread without losing context.</p>
    `,
    ctaLabel: appUrl ? 'Open Pithra' : undefined,
    ctaUrl: appUrl,
  });
  const text = `Hi ${name || 'there'},\n\nWelcome to Pithra! Your account is ready to use.${appUrl ? `\n\nOpen Pithra: ${appUrl}` : ''}`;
  return sendEmail({ to, subject, html, text });
}

export async function sendPasswordResetEmail(
  to: string,
  name: string,
  resetUrl: string
): Promise<SendEmailResult> {
  const safeName = escapeHtml(name || 'there');
  const subject = 'Reset your Pithra password';
  const html = renderBrandedLayout({
    title: 'Reset your password',
    previewText: 'Use this link to set a new Pithra password.',
    bodyHtml: `
      <p style="margin: 0 0 14px;">Hi ${safeName},</p>
      <p style="margin: 0 0 14px;">We received a request to reset the password for your Pithra account. Click the button below to choose a new password. This link expires in 1 hour.</p>
    `,
    ctaLabel: 'Reset Password',
    ctaUrl: resetUrl,
    footerNote: 'If you did not request a password reset, you can safely ignore this email.',
  });
  const text = `Hi ${name || 'there'},\n\nWe received a request to reset your Pithra password. Open this link to set a new password (expires in 1 hour):\n\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`;
  return sendEmail({ to, subject, html, text });
}

export async function sendPasswordChangedEmail(
  to: string,
  name: string
): Promise<SendEmailResult> {
  const safeName = escapeHtml(name || 'there');
  const subject = 'Your Pithra password was changed';
  const html = renderBrandedLayout({
    title: 'Password updated',
    previewText: 'Your Pithra password has been changed.',
    bodyHtml: `
      <p style="margin: 0 0 14px;">Hi ${safeName},</p>
      <p style="margin: 0 0 14px;">This is a confirmation that the password for your Pithra account was just changed, and all previous sessions have been signed out.</p>
      <p style="margin: 0;">If you did not make this change, please reset your password immediately or contact support.</p>
    `,
  });
  const text = `Hi ${name || 'there'},\n\nYour Pithra password was just changed and all previous sessions were signed out.\n\nIf you did not make this change, please reset your password immediately.`;
  return sendEmail({ to, subject, html, text });
}

export async function sendBroadcastEmail(
  to: string,
  name: string,
  subject: string,
  message: string
): Promise<SendEmailResult> {
  const safeName = escapeHtml(name || 'there');
  const paragraphs = message
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map(
      (p) =>
        `<p style="margin: 0 0 14px;">${escapeHtml(p).replace(/\r?\n/g, '<br />')}</p>`
    )
    .join('');

  const html = renderBrandedLayout({
    title: subject,
    previewText: message.slice(0, 120),
    bodyHtml: `
      <p style="margin: 0 0 14px;">Hi ${safeName},</p>
      ${paragraphs || `<p style="margin: 0 0 14px;">${escapeHtml(message)}</p>`}
    `,
    footerNote: 'You received this announcement because you have an active account on Pithra.',
  });
  const text = `Hi ${name || 'there'},\n\n${message}\n\n— The Pithra Team`;
  return sendEmail({ to, subject, html, text });
}
