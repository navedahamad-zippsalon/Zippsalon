import Link from "next/link";
import { Fragment, type ReactNode } from "react";
/** Small Markdown subset rendered as React elements, so stored text can never inject HTML. */
const safe = (h: string) => /^(https?:\/\/|\/(?!\/)|mailto:|tel:|#)/i.test(h);
function inline(t: string): ReactNode[] {
  return t.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g).map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
    const m = p.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (m && safe(m[2])) return m[2].startsWith("/") ? <Link key={i} href={m[2]}>{m[1]}</Link> : <a key={i} href={m[2]} rel="noopener noreferrer">{m[1]}</a>;
    return <Fragment key={i}>{m ? m[1] : p}</Fragment>;
  });
}
export function Markdown({ text }: { text: string }) {
  return <>{text.replace(/\r/g, "").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).map((b, i) => {
    const h = b.match(/^(#{2,3}) (.+)$/);
    if (h) return h[1].length === 2 ? <h2 key={i}>{inline(h[2])}</h2> : <h3 key={i}>{inline(h[2])}</h3>;
    const lines = b.split("\n");
    if (lines.every((l) => /^[-*] /.test(l))) return <ul key={i}>{lines.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}</ul>;
    if (lines.every((l) => /^\d+\. /.test(l))) return <ol key={i}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\d+\. /, ""))}</li>)}</ol>;
    return <p key={i}>{inline(lines.join(" "))}</p>;
  })}</>;
}
