import { desc } from "drizzle-orm";
import { retryEmail } from "@/app/actions/admin";
import { db, schema as s } from "@/db";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/queries";
export default async function Outbox({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requireUser("settings");
  const rows = await db().select().from(s.emailOutbox).orderBy(desc(s.emailOutbox.createdAt)).limit(100), saved = (await searchParams).saved, ready = Boolean(process.env.SMTP_URL);
  return <><h1 className="h-lg text-navy">Email outbox</h1><p className="mt-2 max-w-2xl text-slate">Every email the website prepares is kept here, newest first.</p>{!ready && <p className="mt-4 max-w-2xl rounded-md border border-gold bg-[#fff8e8] px-4 py-3">Email is not connected, so these messages have not been sent. Set SMTP_URL and MAIL_FROM on the server.</p>}{saved && <p role="status" className={`mt-4 font-medium ${saved === "1" ? "text-[#126b3a]" : "text-[#b42318]"}`}>{saved === "1" ? "Email sent." : "The email was not sent."}</p>}
    <ul className="mt-6 space-y-3">{rows.map((m) => <li key={m.id} className="rounded-md bg-white"><details><summary className="flex flex-wrap justify-between gap-3 p-4"><span><strong>{m.subject}</strong><br /><span className="text-slate">To {m.to}, {fmtDate(m.createdAt)}</span></span><span className={m.status === "Sent" ? "text-[#126b3a]" : "text-[#b42318]"}>{m.status}</span></summary><div className="border-t border-line p-4"><pre className="font-sans whitespace-pre-wrap">{m.body}</pre>{m.error && <p className="mt-3 text-[#b42318]">{m.error}</p>}{ready && m.status !== "Sent" && <form action={retryEmail.bind(null, m.id)} className="mt-4"><button className="btn btn-line">Send again</button></form>}</div></details></li>)}</ul>{!rows.length && <p className="mt-6 text-slate">No emails yet.</p>}</>;
}
