import nodemailer from "nodemailer";

let transporter;

// Created on first use so the server can still start without email settings
const getTransporter = () => {
  if (transporter) return transporter;

  const { EMAIL_USER, EMAIL_PASS, SMTP_HOST, SMTP_PORT } = process.env;

  if (!EMAIL_USER || !EMAIL_PASS) {
    throw new Error("EMAIL_USER and EMAIL_PASS must be set in your .env file");
  }

  const auth = { user: EMAIL_USER, pass: EMAIL_PASS };
  const port = Number(SMTP_PORT) || 587;

  // Uses Gmail by default; set SMTP_HOST (and SMTP_PORT) for any other provider
  transporter = nodemailer.createTransport(
    SMTP_HOST
      ? { host: SMTP_HOST, port, secure: port === 465, auth }
      : { service: "gmail", auth },
  );

  return transporter;
};

const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );

const passwordResetHtml = ({ name, resetUrl, expiresInMinutes }) => `
  <div style="font-family: Arial, sans-serif; background-color:#f9fafb; padding:30px;">
    <div style="max-width:600px; margin:auto; background:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 2px 8px rgba(0,0,0,0.1);">

      <div style="background:linear-gradient(90deg,#7c3aed,#a855f7); padding:20px; text-align:center;">
        <h1 style="color:#ffffff; margin:0; font-size:22px; font-weight:600;">ZippSalon</h1>
      </div>

      <div style="padding:30px; color:#374151;">
        <h2 style="margin-top:0; font-size:20px; color:#111827;">Password Reset Request</h2>
        <p style="font-size:15px; line-height:1.6;">Hello <b>${escapeHtml(name)}</b>,</p>
        <p style="font-size:15px; line-height:1.6;">
          We received a request to reset your ZippSalon account password.
          If this was you, click the button below to set a new password:
        </p>

        <div style="text-align:center; margin:30px 0;">
          <a href="${escapeHtml(resetUrl)}"
            style="background-color:#7c3aed; color:#ffffff; padding:12px 28px; border-radius:6px; text-decoration:none; font-weight:600; font-size:15px; display:inline-block;">
            Reset Password
          </a>
        </div>

        <p style="font-size:14px; line-height:1.6; color:#6b7280;">
          This link will expire in <b>${expiresInMinutes} minutes</b>.
          If you didn't request this, please ignore this email. Your password will not change.
        </p>

        <p style="font-size:14px; margin-top:25px;">Best regards,<br/>The ZippSalon Team</p>
      </div>

      <div style="background:#f3f4f6; padding:15px; text-align:center; font-size:12px; color:#6b7280;">
        &copy; ${new Date().getFullYear()} ZippSalon. All rights reserved.
      </div>
    </div>
  </div>
`;

export const sendPasswordResetEmail = ({
  to,
  name,
  resetUrl,
  expiresInMinutes,
}) =>
  getTransporter().sendMail({
    from: `"ZippSalon Team" <${process.env.EMAIL_USER}>`,
    to,
    subject: "Reset Your Password - ZippSalon",
    text: `Hello ${name},\n\nReset your ZippSalon password using this link (expires in ${expiresInMinutes} minutes):\n${resetUrl}\n\nIf you didn't request this, ignore this email.`,
    html: passwordResetHtml({ name, resetUrl, expiresInMinutes }),
  });

// Generic mail sender shared by proposal emails and other flows
export const sendEmail = ({ to, subject, html, text, attachments }) =>
  getTransporter().sendMail({
    from: `"ZippSalon Team" <${process.env.EMAIL_USER}>`,
    to,
    subject,
    text,
    html,
    attachments,
  });
