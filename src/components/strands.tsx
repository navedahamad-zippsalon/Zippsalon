/** Signature graphic, drawn from the ribbon in the logo: separate strands gather in a V, then rise as one, blue to gold. */
const N = 7, W = 1440, STARTS = [2, 5, 0, 6, 3, 1, 4];
const ease = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * x * (x * (x * 6 - 15) + 10); };
const centre = (x: number) => 376 + 128 * ease((x - 360) / 330) - 800 * ease((x - 650) / 1060);
function offset(k: number, x: number) {
  const loose = 1 - ease((x - 200) / 500), order = (k - 3) * 19, start = (STARTS[k] - 3) * 43;
  return order * (1 - loose) + start * loose + Math.sin(x / 74 + k * 1.9) * 20 * loose * ease((x - 190) / 160);
}
const pt = (k: number, x: number): [number, number] => {
  const slope = (centre(x + 2) - centre(x - 2)) / 4, n = Math.hypot(1, slope), o = offset(k, x), tight = ease((x - 420) / 260);
  return [x - (slope / n) * o * tight, centre(x) + o * (1 - tight) + (o / n) * tight];
};
const path = (k: number, from: number) => { let d = ""; for (let x = from; x <= W + 60; x += 14) { const [a, b] = pt(k, x); d += `${d ? "L" : "M"}${a.toFixed(1)} ${b.toFixed(1)}`; } return d; };

/** Quiet cut of the finished ribbon for inner pages. */
export function RibbonCorner({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="620 0 820 600" preserveAspectRatio="xMaxYMid slice" className={`overflow-visible ${className}`} aria-hidden="true">
      <defs><linearGradient id="rc" gradientUnits="userSpaceOnUse" x1="640" y1="0" x2={W} y2="0"><stop offset="0" stopColor="#2563eb" stopOpacity="0" /><stop offset=".25" stopColor="#2563eb" /><stop offset=".55" stopColor="#4d8dff" /><stop offset=".75" stopColor="#d79a2b" /><stop offset="1" stopColor="#f0b43c" /></linearGradient></defs>
      {Array.from({ length: N }, (_, k) => <path key={k} d={path(k, 600)} fill="none" stroke="url(#rc)" strokeWidth={k % 3 === 0 ? 13 : 10} opacity={k % 2 ? 0.78 : 1} />)}
    </svg>
  );
}
/** One mark per solution, built from the same three strands. */
const GLYPHS: Record<string, [string, string, string]> = {
  merge: ["M4 8H22C34 8 34 24 46 24H76", "M4 24H76", "M4 40H22C34 40 34 24 46 24H76"],
  stops: ["M4 8H76", "M4 24H58", "M4 40H40"],
  funnel: ["M4 6C30 6 38 18 76 18", "M4 24H76", "M4 42C30 42 38 30 76 30"],
  rise: ["M4 40H28L52 8H76", "M14 40H38L62 8H76", "M24 40H48L72 8H76"],
  loop: ["M4 40H50A16 16 0 1 0 34 24V30", "M4 32H50A8 8 0 1 0 42 24", "M50 24H76"],
  shield: ["M10 6H70V22C70 34 56 42 40 46", "M10 6V22C10 34 24 42 40 46", "M24 22L36 32L56 14"],
  grid: ["M4 10H76M4 38H76", "M20 2V46M60 2V46", "M4 24H76M40 2V46"],
  relay: ["M4 8H30L42 24", "M20 24H60", "M38 24L50 40H76"],
  bend: ["M4 4L24 42L44 14H76", "M14 4L28 30L40 6H76", "M4 24L14 44H30L48 22H76"],
  ledger: ["M4 8H48M58 8H76", "M4 24H36M58 24H76", "M4 40H42M58 40H76"],
};
export function Glyph({ name, className = "" }: { name: string; className?: string }) {
  const g = GLYPHS[name] ?? GLYPHS.merge;
  return (
    <svg viewBox="0 0 80 50" className={className} fill="none" strokeWidth="5" strokeLinejoin="round" aria-hidden="true">
      <path d={g[0]} stroke="#2563eb" /><path d={g[1]} stroke="#8fb2ff" /><path d={g[2]} stroke="#e0a02a" />
    </svg>
  );
}
/** Abstract picture of what each product organises. Deliberately not a mock screenshot. */
export function ProductArt({ slug, accent, className = "" }: { slug: string; accent: string; className?: string }) {
  const soft = `color-mix(in srgb, ${accent} 28%, white)`, mid = `color-mix(in srgb, ${accent} 60%, white)`;
  const art: Record<string, React.ReactNode> = {
    "velora-one": <>{[0, 1, 2, 3, 4].map((k) => <path key={k} d={`M0 ${30 + k * 55}H${90 + k * 8}C190 ${30 + k * 55} 190 ${116 + k * 12} 280 ${116 + k * 12}H400`} fill="none" stroke={[accent, mid, "#f0b43c", mid, accent][k]} strokeWidth="10" />)}<rect x="270" y="88" width="76" height="100" rx="12" fill="#fff" stroke={accent} strokeWidth="8" /></>,
    zippsalon: <>{["60,0,2", "130,1,3", "50,2,2", "95,0,5", "60,2,5", "80,1,6.4"].map((r, i) => { const [w, c, y] = r.split(",").map(Number); return <rect key={i} x={40 + c * 115} y={-20 + y * 36} width="96" height={w * 0.7} rx="10" fill={i % 3 === 0 ? accent : i % 3 === 1 ? mid : soft} />; })}<path d="M0 142H400" stroke="#101d35" strokeWidth="3" /><circle cx="24" cy="142" r="9" fill="#101d35" /></>,
    staybuddy: <>{Array.from({ length: 24 }, (_, i) => { const full = ![3, 8, 13, 14, 21].includes(i); return <path key={i} d={`M${40 + (i % 6) * 56} ${64 + Math.floor(i / 6) * 58}v-22a18 18 0 0 1 36 0v22z`} fill={full ? (i % 4 ? mid : accent) : "#fff"} stroke={full ? "none" : accent} strokeWidth="3" />; })}</>,
    tutorconnect: <>{[[70, 60, 250, 110], [70, 140, 330, 60], [70, 220, 300, 215]].map(([a, b, c, d], i) => <g key={i}><path d={`M${a} ${b}C${a + 100} ${b} ${c - 100} ${d} ${c} ${d}`} fill="none" stroke={i === 1 ? "#f0b43c" : mid} strokeWidth="8" /><circle cx={a} cy={b} r="24" fill={i === 1 ? accent : soft} /><rect x={c - 22} y={d - 22} width="44" height="44" rx="10" fill={i === 1 ? accent : soft} /></g>)}</>,
  };
  return <svg viewBox="0 0 400 280" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">{art[slug] ?? art["velora-one"]}</svg>;
}
