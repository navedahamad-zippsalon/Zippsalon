"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export type NavItem = { label: string; href: string; base?: string[]; children?: { label: string; href: string; note?: string }[] };
const Chevron = () => <svg viewBox="0 0 12 8" className="h-2 w-3" aria-hidden="true"><path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" strokeWidth="2" /></svg>;

export function Brand({ name, dark = false }: { name: string; dark?: boolean }) {
  const [first, ...rest] = name.split(" ");
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2 sm:gap-3" aria-label={`${name}, home`}>
      <Image src="/brand/emblem.webp" alt="" width={480} height={244} className="h-8 w-auto sm:h-9 lg:h-10" priority />
      <span className={`font-head text-[1.05rem] leading-none sm:text-lg tracking-tight lg:text-xl ${dark ? "text-white" : "text-navy"}`}><b className="font-extrabold">{first}</b> <span className={dark ? "font-medium text-gold" : "font-medium text-gold-ink"}>{rest.join(" ")}</span></span>
    </Link>
  );
}
export function Header({ brand, nav }: { brand: string; nav: NavItem[] }) {
  const path = usePathname(), ref = useRef<HTMLElement>(null);
  const [open, setOpen] = useState<string | null>(null), [menu, setMenu] = useState(false);
  useEffect(() => { setOpen(null); setMenu(false); }, [path]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { if (open) ref.current?.querySelector<HTMLElement>(`[data-menu="${open}"]`)?.focus(); setOpen(null); setMenu(false); } };
    const away = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(null); };
    addEventListener("keydown", key); addEventListener("pointerdown", away); addEventListener("focusin", away);
    return () => { removeEventListener("keydown", key); removeEventListener("pointerdown", away); removeEventListener("focusin", away); };
  }, [open]);
  useEffect(() => { document.body.style.overflow = menu ? "hidden" : ""; return () => { document.body.style.overflow = ""; }; }, [menu]);
  const active = (n: NavItem) => (n.href === "/" ? path === "/" : [n.href, ...(n.base ?? [])].some((b) => path === b || path.startsWith(`${b}/`)));
  return (
    <header ref={ref} className="sticky top-0 z-50 border-b border-line bg-white">
      <div className="wrap flex h-18 items-center justify-between gap-4">
        <Brand name={brand} />
        <nav aria-label="Main" className="hidden xl:block">
          <ul className="flex items-center">
            {nav.map((n) => (
              <li key={n.label} className={n.children && n.children.length > 6 ? "" : "relative"}>
                {n.children ? (
                  <button data-menu={n.label} aria-expanded={open === n.label} aria-controls={`m-${n.label}`} onClick={() => setOpen(open === n.label ? null : n.label)}
                    className={`flex h-18 items-center gap-1.5 border-b-3 px-2 text-[.92rem] whitespace-nowrap font-medium hover:text-blue ${active(n) ? "border-gold" : "border-transparent"} ${open === n.label ? "text-blue" : ""}`}>{n.label}<Chevron /></button>
                ) : (
                  <Link href={n.href} aria-current={path === n.href ? "page" : undefined} className={`flex h-18 items-center border-b-3 px-2 text-[.92rem] whitespace-nowrap font-medium hover:text-blue ${active(n) ? "border-gold" : "border-transparent"}`}>{n.label}</Link>
                )}
                {n.children && open === n.label && (
                  <div id={`m-${n.label}`} className={`absolute top-full border border-line bg-white p-4 shadow-[0_24px_48px_-20px_rgba(16,29,53,.35)] ${n.children.length > 6 ? "left-1/2 w-[min(860px,94vw)] -translate-x-1/2" : "left-0 w-80"}`}>
                    <ul onClick={() => setOpen(null)} className={n.children.length > 6 ? "grid grid-cols-2 gap-x-4" : ""}>
                      {n.children.map((c) => <li key={c.href}><Link href={c.href} aria-current={path === c.href ? "page" : undefined} className="block rounded-md px-3 py-2.5 hover:bg-mist"><span className="block font-semibold">{c.label}</span>{c.note && <span className="block text-sm text-slate">{c.note}</span>}</Link></li>)}
                    </ul>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center sm:gap-2">
          <Link href="/search" aria-label="Search" className="grid size-11 place-items-center rounded-md hover:bg-mist"><svg viewBox="0 0 20 20" className="size-5" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m13 13 5 5" stroke="currentColor" strokeWidth="2" /></svg></Link>
          <Link href="/contact-us" className="btn btn-blue hidden! min-h-11! px-4! py-2! text-[.92rem]! whitespace-nowrap sm:inline-flex!">Talk to Our Experts</Link>
          <button className="grid size-11 place-items-center rounded-md hover:bg-mist xl:hidden" aria-expanded={menu} aria-controls="mobile-nav" aria-label={menu ? "Close menu" : "Open menu"} onClick={() => setMenu(!menu)}>
            <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true"><path d={menu ? "M5 5l14 14M19 5L5 19" : "M3 6h18M3 12h18M3 18h18"} stroke="currentColor" strokeWidth="2.2" /></svg>
          </button>
        </div>
      </div>
      {menu && (
        <nav id="mobile-nav" aria-label="Main" className="fixed inset-x-0 top-18 bottom-0 overflow-y-auto overscroll-contain bg-white xl:hidden">
          <ul onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setMenu(false); }} className="wrap divide-y divide-line pt-2 pb-8">
            {nav.map((n) => (
              <li key={n.label}>
                {n.children ? (
                  <details name="mobile-nav" open={active(n)}>
                    <summary className="flex min-h-14 items-center justify-between font-head text-lg font-semibold">{n.label}<Chevron /></summary>
                    <ul className="pb-4">{n.children.map((c) => <li key={c.href}><Link href={c.href} aria-current={path === c.href ? "page" : undefined} className="block py-2.5 pl-4 text-slate aria-[current]:font-semibold aria-[current]:text-blue">{c.label}</Link></li>)}</ul>
                  </details>
                ) : <Link href={n.href} className="flex min-h-14 items-center font-head text-lg font-semibold">{n.label}</Link>}
              </li>
            ))}
            <li className="pt-6"><Link href="/contact-us" className="btn btn-blue w-full">Talk to Our Experts</Link></li>
          </ul>
        </nav>
      )}
    </header>
  );
}
