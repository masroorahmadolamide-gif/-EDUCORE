const nodemailer = require('nodemailer');

const isEmailConfigured = () => {
  const port = Number(process.env.SMTP_PORT);
  return Boolean(
    process.env.SMTP_HOST &&
    Number.isInteger(port) &&
    port > 0 &&
    port <= 65535 &&
    process.env.SMTP_USER && 
    process.env.SMTP_PASSWORD
  );
};

const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[character]));

const sendVerificationEmail = async (email, token, details = {}) => {
  if (!isEmailConfigured()) {
    throw new Error('SMTP email delivery is not configured.');
  }

  const port = Number(process.env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP port configuration is invalid.');
  }

  const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173')
    .replace(/\/+$/, '');
  const verificationUrl =
    `${frontendUrl}/#verify-email=${encodeURIComponent(token)}`;
  const schoolName = details.schoolName
    ? String(details.schoolName)
    : '';
  const adminEmail = details.adminEmail
    ? String(details.adminEmail)
    : '';
  const contextText = schoolName
    ? ` A school registration was submitted for ${schoolName}${adminEmail ? ` with administrator email ${adminEmail}` : ''}.`
    : '';
  const contextHtml = schoolName
    ? `<p>A school registration was submitted for <strong>${escapeHtml(schoolName)}</strong>${adminEmail ? ` with administrator email ${escapeHtml(adminEmail)}` : ''}.</p>`
    : '';

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD
    }
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: email,
    subject: 'Verify your EDUCORE email',
    text: `Verify your email address for EDUCORE.${contextText} If you did not expect this request, ignore this message. Verification link: ${verificationUrl}`,
    html: `<p>Verify your email address for EDUCORE.</p>${contextHtml}<p><a href="${escapeHtml(verificationUrl)}">Verify email</a></p><p>This link expires in 24 hours. If you did not expect this request, ignore this message.</p>`
  });
};

module.exports = { isEmailConfigured, sendVerificationEmail };
