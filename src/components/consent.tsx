"use client";
import Link from "next/link";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { saveConsent } from "@/app/actions/public";

const read = () => document.cookie.match(/(?:^|; )velora_consent=([01])([01])/);
export function Consent({ gtmId, gaId }: { gtmId: string; gaId: string }) {
  const [show, setShow] = useState(false), [detail, setDetail] = useState(false), [a, setA] = useState(false), [m, setM] = useState(false);
  const [on, setOn] = useState({ a: false, m: false }), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const c = read();
    if (c) { setOn({ a: c[1] === "1", m: c[2] === "1" }); setA(c[1] === "1"); setM(c[2] === "1"); } else setShow(true);
    const reopen = () => { setDetail(true); setShow(true); setTimeout(() => box.current?.focus()); };
    addEventListener("velora:cookies", reopen);
    return () => removeEventListener("velora:cookies", reopen);
  }, []);
  async function save(x: boolean, y: boolean) {
    setA(x); setM(y); setShow(false); setDetail(false);
    const had = on;
    setOn({ a: x, m: y });
    await saveConsent(x, y).catch(() => {});
    if ((had.a && !x) || (had.m && !y)) location.reload(); // stops tools that were already running
  }
  const analytics = on.a && /^G-[A-Z0-9]+$/.test(gaId), tags = (on.a || on.m) && /^GTM-[A-Z0-9]+$/.test(gtmId);
  return (
    <>
      {(analytics || tags) && <Script id="consent-mode">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('consent','default',{analytics_storage:'${on.a ? "granted" : "denied"}',ad_storage:'${on.m ? "granted" : "denied"}',ad_user_data:'${on.m ? "granted" : "denied"}',ad_personalization:'${on.m ? "granted" : "denied"}'});gtag('js',new Date());${analytics ? `gtag('config','${gaId}');` : ""}${tags ? "dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});" : ""}`}</Script>}
      {analytics && <Script src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} />}
      {tags && <Script src={`https://www.googletagmanager.com/gtm.js?id=${gtmId}`} />}
      {show && (
        <div ref={box} tabIndex={-1} role="region" aria-label="Cookie settings" className="fixed inset-x-3 bottom-3 z-40 rounded-lg border border-line bg-white p-5 shadow-[0_20px_50px_-12px_rgba(16,29,53,.45)] sm:left-auto sm:w-[27rem]">
          <p className="font-head text-lg font-bold">Your cookie choices</p>
          <p className="mt-1 text-[.95rem] text-slate">Essential cookies keep this website working. Analytics and marketing cookies are used only if you allow them. <Link href="/cookie-policy" className="link">Cookie policy</Link></p>
          {detail && (
            <div className="mt-3 divide-y divide-line border-y border-line text-[.95rem]">
              <p className="flex justify-between py-2.5"><span>Essential</span><span className="text-slate">Always on</span></p>
              {([["Analytics", a, setA], ["Marketing", m, setM]] as const).map(([l, v, set]) => <label key={l} className="flex cursor-pointer justify-between py-2.5">{l}<input type="checkbox" className="size-5 accent-blue" checked={v} onChange={(e) => set(e.target.checked)} /></label>)}
            </div>
          )}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button className="btn btn-line min-h-11! px-3! py-2! text-[.95rem]!" onClick={() => save(false, false)}>Essential only</button>
            {detail ? <button className="btn btn-blue min-h-11! px-3! py-2! text-[.95rem]!" onClick={() => save(a, m)}>Save choices</button> : <button className="btn btn-line min-h-11! px-3! py-2! text-[.95rem]!" onClick={() => save(true, true)}>Accept all</button>}
            {!detail && <button className="link col-span-2 py-1.5 text-[.95rem]" onClick={() => setDetail(true)}>Choose cookies</button>}
          </div>
        </div>
      )}
    </>
  );
}
export const CookieButton = () => <button className="cursor-pointer text-left hover:text-white hover:underline" onClick={() => dispatchEvent(new Event("velora:cookies"))}>Cookie settings</button>;
export const PrintButton = () => <button className="btn btn-blue no-print" onClick={() => print()}>Print or save as PDF</button>;
