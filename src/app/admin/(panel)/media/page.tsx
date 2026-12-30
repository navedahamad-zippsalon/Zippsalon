import { desc } from "drizzle-orm";
import { deleteMedia, uploadMedia } from "@/app/actions/admin";
import { ActionForm, Confirm } from "@/components/admin";
import { db, schema as s } from "@/db";
import { requireUser } from "@/lib/auth";
export default async function Media({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requireUser("media");
  const list = await db().select().from(s.mediaAssets).orderBy(desc(s.mediaAssets.createdAt)).limit(200), saved = (await searchParams).saved;
  return (
    <><h1 className="h-lg text-navy">Media library</h1><p className="mt-2 max-w-2xl text-slate">Upload photographs you own or have permission to use. If people are recognisable, get their consent first.</p>{saved && <p role="status" className="mt-4 font-medium text-[#126b3a]">{saved === "deleted" ? "Deleted." : "Uploaded."}</p>}
      <ActionForm key={list[0]?.id ?? "none"} action={uploadMedia} submit="Upload image" className="mt-6 max-w-3xl rounded-md bg-white p-6"><div className="grid gap-5 md:grid-cols-2"><div><label htmlFor="file" className="mb-1.5 block font-semibold">Image</label><input id="file" name="file" type="file" accept="image/png,image/jpeg,image/webp" className="input" /><p className="mt-1 text-sm text-slate">PNG, JPG or WebP, up to 5 MB.</p></div><div><label htmlFor="alt" className="mb-1.5 block font-semibold">Description</label><input id="alt" name="alt" className="input" maxLength={250} /></div></div></ActionForm>
      {list.length ? <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.map((m) => <li key={m.id} className="rounded-md bg-white p-4">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`/media/${m.id}`} alt={m.alt} loading="lazy" className="aspect-3/2 w-full rounded bg-mist object-contain" /><p className="mt-3 truncate font-semibold">{m.filename}</p><p className="text-sm text-slate">{m.alt}</p><label className="mt-2 block text-sm">Address<input readOnly value={`/media/${m.id}`} className="input text-sm" /></label><div className="mt-2"><Confirm action={deleteMedia.bind(null, m.id)} label="Delete" question="Pages that use this image will no longer show it." yes="Delete" /></div></li>)}</ul> : <p className="mt-6 text-slate">No images yet.</p>}</>
  );
}
