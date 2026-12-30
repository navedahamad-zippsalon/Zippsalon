"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <section className="wrap py-24"><h1 className="h-lg">This page did not load</h1><p className="lede mt-4 text-slate">Something failed on our side. If you were sending a form, it may not have reached us.</p><button className="btn btn-blue mt-8" onClick={reset}>Try again</button></section>;
}
