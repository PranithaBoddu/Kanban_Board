const nodemailer = require('nodemailer');
const env = require('../config/env');
const { AppError } = require('../middleware/errorMiddleware');

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';
const MAILJET_API_URL = 'https://api.mailjet.com/v3.1/send';

let customTransportOverride = null;

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getSmtpConfig() {
  return env.smtp;
}

function getBrevoConfig() {
  return {
    apiKey: process.env.BREVO_API_KEY || env.brevo.apiKey,
    senderEmail:
      process.env.BREVO_SENDER_EMAIL ||
      env.brevo.senderEmail ||
      env.smtp.user,
    senderName: process.env.BREVO_SENDER_NAME || env.brevo.senderName || 'KanbanFlow',
  };
}

function getMailjetConfig() {
  return {
    apiKey: process.env.MAILJET_API_KEY || env.mailjet.apiKey,
    secretKey: process.env.MAILJET_SECRET_KEY || env.mailjet.secretKey,
    senderEmail:
      process.env.MAILJET_SENDER_EMAIL ||
      env.mailjet.senderEmail ||
      process.env.BREVO_SENDER_EMAIL ||
      env.smtp.user,
    senderName:
      process.env.MAILJET_SENDER_NAME ||
      env.mailjet.senderName ||
      'KanbanFlow',
  };
}

function isSmtpConfigured() {
  const { host, user, pass } = getSmtpConfig();
  return Boolean(host && user && pass);
}

function isBrevoConfigured() {
  const { apiKey, senderEmail } = getBrevoConfig();
  return Boolean(apiKey && senderEmail);
}

function isMailjetConfigured() {
  const { apiKey, secretKey, senderEmail } = getMailjetConfig();
  return Boolean(apiKey && secretKey && senderEmail);
}

/**
 * Creates a Nodemailer transporter using environment variables only.
 */
function createMailTransporter() {
  if (customTransportOverride) {
    return customTransportOverride;
  }

  if (!isSmtpConfigured()) {
    throw new AppError(
      'Email service is not configured. Set Brevo API or SMTP environment variables.',
      503
    );
  }

  const { host, port, secure, user, pass } = getSmtpConfig();

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user,
      pass,
    },
  });
}

/**
 * Verifies SMTP connectivity without exposing credentials in errors or logs.
 */
async function verifySmtpConnection() {
  const transporter = createMailTransporter();
  await transporter.verify();
  return true;
}

async function sendViaBrevo({ toEmail, subject, text, html }) {
  const { apiKey, senderEmail, senderName } = getBrevoConfig();

  if (!senderEmail) {
    throw new AppError(
      'BREVO_SENDER_EMAIL is required when using Brevo email delivery.',
      503
    );
  }

  let response;
  try {
    response = await fetch(BREVO_API_URL, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: toEmail }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
    });
  } catch {
    throw new AppError(
      'Unable to reach Brevo email API right now. Please try again shortly.',
      502
    );
  }

  if (!response.ok) {
    throw new AppError(
      'Unable to send invitation email via Brevo. Please verify your Brevo API key and verified sender email.',
      502
    );
  }
}

async function sendViaMailjet({ toEmail, subject, text, html }) {
  const { apiKey, secretKey, senderEmail, senderName } = getMailjetConfig();

  if (!senderEmail) {
    throw new AppError(
      'MAILJET_SENDER_EMAIL is required when using Mailjet email delivery.',
      503
    );
  }

  const credentials = Buffer.from(`${apiKey}:${secretKey}`).toString('base64');

  let response;
  try {
    response = await fetch(MAILJET_API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Basic ${credentials}`,
      },
      body: JSON.stringify({
        Messages: [
          {
            From: { Email: senderEmail, Name: senderName },
            To: [{ Email: toEmail }],
            TrackClicks: 'disabled',
            TrackOpens: 'disabled',
            Subject: subject,
            TextPart: text,
            HTMLPart: html,
          },
        ],
      }),
    });
  } catch {
    throw new AppError(
      'Unable to reach Mailjet email API right now. Please try again shortly.',
      502
    );
  }

  if (!response.ok) {
    throw new AppError(
      'Unable to send invitation email via Mailjet. Please verify your Mailjet keys and verified sender email.',
      502
    );
  }
}

/**
 * Sends a board invitation email with a 24-hour expiring join link.
 * Uses Brevo HTTPS API when BREVO_API_KEY is set (for free hosts that block SMTP ports),
 * or Nodemailer SMTP locally.
 */
async function sendBoardInvitationEmail({
  toEmail,
  boardTitle,
  inviterName,
  inviteUrl,
}) {
  const safeTitle = escapeHtml(boardTitle);
  const safeInviter = escapeHtml(inviterName);
  const safeUrl = escapeHtml(inviteUrl);

  const subject = `${inviterName} invited you to join "${boardTitle}" on KanbanFlow`;

  const text = [
    `Hi,`,
    '',
    `${inviterName} has invited you to collaborate on the Kanban board "${boardTitle}".`,
    '',
    `Open this link to accept your invitation (expires in 24 hours):`,
    inviteUrl,
    '',
    `Note: You will need to log in or register using ${toEmail} to accept this invitation.`,
  ].join('\n');

  const html = `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 560px; margin: 0 auto; color: #0f172a;">
      <h2 style="margin-bottom: 12px;">You're invited to collaborate on KanbanFlow</h2>
      <p style="line-height: 1.5; color: #334155;">
        <strong>${safeInviter}</strong> invited you to join the board
        <strong>&ldquo;${safeTitle}&rdquo;</strong>.
      </p>
      <p style="margin: 24px 0;">
        <a
          href="${safeUrl}"
          style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 20px; border-radius: 8px;"
        >
          Accept Board Invitation
        </a>
      </p>
      <p style="font-size: 14px; color: #475569; line-height: 1.5;">
        This invitation link expires in <strong>24 hours</strong>. You will need to sign in or create an account using
        <strong>${escapeHtml(toEmail)}</strong> to join the board.
      </p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
      <p style="font-size: 12px; color: #64748b;">
        If the button does not work, copy and paste this link into your browser:<br />
        <span>${safeUrl}</span>
      </p>
    </div>
  `;

  if (customTransportOverride) {
    try {
      await customTransportOverride.sendMail({
        from: getSmtpConfig().from || getSmtpConfig().user || 'noreply@kanbanflow.local',
        to: toEmail,
        subject,
        text,
        html,
      });
      return;
    } catch {
      throw new AppError(
        'Unable to send invitation email right now. Please verify email settings.',
        502
      );
    }
  }

  const mailjetConfig = getMailjetConfig();
  if (mailjetConfig.apiKey && mailjetConfig.secretKey) {
    await sendViaMailjet({ toEmail, subject, text, html });
    return;
  }

  if (getBrevoConfig().apiKey) {
    await sendViaBrevo({ toEmail, subject, text, html });
    return;
  }

  const transporter = createMailTransporter();
  const { from } = getSmtpConfig();

  try {
    await transporter.sendMail({
      from: from || getSmtpConfig().user,
      to: toEmail,
      subject,
      text,
      html,
    });
  } catch {
    throw new AppError(
      'Unable to send invitation email right now. Please verify SMTP settings.',
      502
    );
  }
}

/**
 * Allows automated tests to plug in a mock transporter without external SMTP traffic.
 */
function setMailTransporterForTests(transporter) {
  customTransportOverride = transporter;
}

module.exports = {
  isSmtpConfigured,
  isBrevoConfigured,
  isMailjetConfigured,
  verifySmtpConnection,
  sendBoardInvitationEmail,
  setMailTransporterForTests,
};
