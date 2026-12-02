// Email notifications. Sends only when SMTP_HOST is set (see .env.example); otherwise logs and carries on,
// so the site works fully without a mail server: every request is stored and shown in the admin panel.
import nodemailer from "nodemailer";

let transport = null;
if (process.env.SMTP_HOST) {
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || "") === "true",
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
}
export const mailEnabled = () => !!transport;

// Admin > Settings > Send test email. Unlike sendMail, a failure is reported back.
export async function testMail(to) {
  if (!transport) throw new Error("SMTP is not set up.");
  await transport.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject: "KuberKosh test email",
    text: "This is a test from the KuberKosh admin panel. Email notifications are working." });
}

export async function sendMail({ to, subject, text, replyTo }) {
  if (!to) return;
  if (!transport) { console.log(`[mail] (SMTP not configured) to=${to} subject="${subject}"`); return; }
  try {
    await transport.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, text, replyTo });
  } catch (e) {
    console.error("[mail] failed:", e.message);
  }
}
