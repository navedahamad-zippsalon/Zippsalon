import "server-only";
import { eq } from "drizzle-orm";
import { createTransport, type Transporter } from "nodemailer";
import { db, schema as s } from "@/db";

let transport: Transporter | undefined;
/** Every message is written to email_outbox first, so nothing is lost when SMTP is missing or down. */
export async function sendMail(m: { to: string; subject: string; body: string; replyTo?: string }) {
  if (!m.to) return "No recipient";
  const subject = m.subject.replace(/[\r\n]+/g, " ").slice(0, 200);
  const [row] = await db().insert(s.emailOutbox).values({ to: m.to, subject, body: m.body, replyTo: m.replyTo ?? "", status: "Not sent" }).returning({ id: s.emailOutbox.id });
  if (!process.env.SMTP_URL) return "Not sent";
  let status = "Sent", error = "";
  try {
    transport ??= createTransport(process.env.SMTP_URL);
    await transport.sendMail({ from: process.env.MAIL_FROM, to: m.to, subject, text: m.body, replyTo: m.replyTo || undefined });
  } catch (e) { status = "Failed"; error = e instanceof Error ? e.message : "Unknown error"; console.error("[mail]", error); }
  await db().update(s.emailOutbox).set({ status, error }).where(eq(s.emailOutbox.id, row.id));
  return status;
}
