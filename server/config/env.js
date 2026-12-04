const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '..', '.env') });

function normalizeUrl(url, fallback) {
  return (url || fallback).trim().replace(/\/+$/, '');
}

const smtpPort = Number(process.env.SMTP_PORT || process.env.EMAIL_PORT) || 587;
const smtpSecure =
  process.env.SMTP_SECURE !== undefined
    ? process.env.SMTP_SECURE === 'true'
    : smtpPort === 465;

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: normalizeUrl(process.env.CLIENT_URL, 'http://localhost:5173'),
  mongoUri: process.env.MONGO_URI || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  smtp: {
    host: process.env.SMTP_HOST || process.env.EMAIL_HOST || '',
    port: smtpPort,
    secure: smtpSecure,
    user: process.env.SMTP_USER || process.env.EMAIL_USER || '',
    pass: process.env.SMTP_PASS || process.env.EMAIL_PASS || '',
    from:
      process.env.SMTP_FROM ||
      process.env.EMAIL_FROM ||
      process.env.SMTP_USER ||
      process.env.EMAIL_USER ||
      '',
  },
  brevo: {
    apiKey: process.env.BREVO_API_KEY || '',
    senderEmail:
      process.env.BREVO_SENDER_EMAIL ||
      process.env.SMTP_USER ||
      process.env.EMAIL_USER ||
      '',
    senderName: process.env.BREVO_SENDER_NAME || 'KanbanFlow',
  },
  mailjet: {
    apiKey: process.env.MAILJET_API_KEY || '',
    secretKey: process.env.MAILJET_SECRET_KEY || '',
    senderEmail:
      process.env.MAILJET_SENDER_EMAIL ||
      process.env.BREVO_SENDER_EMAIL ||
      process.env.SMTP_USER ||
      process.env.EMAIL_USER ||
      '',
    senderName:
      process.env.MAILJET_SENDER_NAME ||
      process.env.BREVO_SENDER_NAME ||
      'KanbanFlow',
  },
};

/**
 * Ensures critical secrets and database settings exist before the server starts.
 */
function validateEnv() {
  const missing = [];

  if (!env.mongoUri) missing.push('MONGO_URI');
  if (!env.jwtSecret) missing.push('JWT_SECRET');

  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }

  if (env.jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters long');
  }
}

module.exports = {
  ...env,
  validateEnv,
};
