const nodemailer = require('nodemailer');
const env = require('../config/env');
const { AppError } = require('../middleware/errorMiddleware');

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

function isSmtpConfigured() {
  const { host, user, pass } = getSmtpConfig();
  return Boolean(host && user && pass);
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
      'Email service is not configured. Please set SMTP environment variables.',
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

/**
 * Sends a board invitation email with a 24-hour expiring join link.
 */
async function sendBoardInvitationEmail({
  toEmail,
  boardTitle,
  inviterName,
  inviteUrl,
}) {
  const transporter = createMailTransporter();
  const { from } = getSmtpConfig();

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
  verifySmtpConnection,
  sendBoardInvitationEmail,
  setMailTransporterForTests,
};
